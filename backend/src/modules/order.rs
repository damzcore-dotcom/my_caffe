use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::Utc;
use serde::Deserialize;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{
    AuditLog, KitchenStation, Order, OrderItem, OrderStatus, OrderType, PaymentStatus, RoleCode,
    StockMovement, WsEvent,
};
use crate::modules::auth::{ensure_roles, ensure_tenant_access, Claims, OptionalClaims};
use crate::modules::menu::compute_effective_stock;
use crate::modules::promo::calculate_promo_discount;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct OrderFilterQuery {
    pub station: Option<KitchenStation>,
    pub status: Option<OrderStatus>,
}

#[derive(Debug, Deserialize)]
pub struct CreateOrderItemInput {
    pub menu_id: Uuid,
    pub quantity: i32,
    pub selected_variants: Option<Vec<String>>,
    pub allergy_note: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateOrderRequest {
    pub branch_id: Uuid,
    pub order_type: OrderType,
    pub table_session_id: Option<Uuid>,
    pub session_pin: Option<String>,
    pub table_label: Option<String>,
    pub booking_id: Option<Uuid>,
    pub items: Vec<CreateOrderItemInput>,
    pub promo_code: Option<String>,
    pub customer_note: Option<String>,
    /// True when created by cashier POS (skips customer QR session PIN prompt)
    pub from_pos: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateOrderStatusRequest {
    pub status: OrderStatus,
}

#[derive(Debug, Deserialize)]
pub struct VoidOrderRequest {
    pub reason: String,
}

/// GET /branches/{branch_id}/orders (Staff JWT required for KDS & POS)
pub async fn list_branch_orders(
    claims: Claims,
    Path(branch_id): Path<Uuid>,
    Query(filter): Query<OrderFilterQuery>,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<Order>>> {
    ensure_roles(
        &claims,
        &[
            RoleCode::Kitchen,
            RoleCode::Cashier,
            RoleCode::BranchManager,
            RoleCode::Owner,
            RoleCode::Waiter,
            RoleCode::Display,
        ],
    )?;
    let store = state.store.read().await;
    let branch = store
        .branches
        .iter()
        .find(|b| b.id == branch_id)
        .ok_or_else(|| AppError::NotFound("Cabang tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, branch.tenant_id)?;
    let mut orders: Vec<Order> = store
        .orders
        .iter()
        .filter(|o| o.branch_id == branch_id)
        .filter(|o| {
            if let Some(ref st) = filter.status {
                &o.status == st
            } else {
                true
            }
        })
        .filter(|o| {
            if let Some(ref station) = filter.station {
                o.items.iter().any(|i| &i.station == station)
            } else {
                true
            }
        })
        .cloned()
        .collect();

    orders.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(Json(orders))
}

/// POST /orders — Validates staff JWT for POS or QR session PIN for guests, enforces live BOM & portion stock, computes server-side pricing
pub async fn create_order(
    OptionalClaims(maybe_claims): OptionalClaims,
    State(state): State<AppState>,
    Json(payload): Json<CreateOrderRequest>,
) -> AppResult<Json<Order>> {
    if payload.items.is_empty() {
        return Err(AppError::BadRequest(
            "Pesanan harus memiliki minimal 1 menu".into(),
        ));
    }

    let mut store = state.store.write().await;

    let branch = store
        .branches
        .iter()
        .find(|b| b.id == payload.branch_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Cabang tidak ditemukan".into()))?;

    let is_from_pos = payload.from_pos.unwrap_or(false);
    if is_from_pos {
        let claims = maybe_claims.as_ref().ok_or_else(|| {
            AppError::Unauthorized("Otorisasi staf kasir diperlukan untuk membuat pesanan POS".into())
        })?;
        ensure_roles(
            claims,
            &[
                RoleCode::Cashier,
                RoleCode::BranchManager,
                RoleCode::Owner,
                RoleCode::Waiter,
            ],
        )?;
        ensure_tenant_access(claims, branch.tenant_id)?;
    }

    // Anti-abuse check for customer QR Dine-In orders: require active table session + matching PIN
    let mut resolved_table_label = payload.table_label.clone();
    if payload.order_type == OrderType::DineIn && !is_from_pos {
        let session_id = payload.table_session_id.ok_or_else(|| {
            AppError::BadRequest("Sesi meja aktif wajib dipilih untuk order QR meja".into())
        })?;

        let session = store
            .table_sessions
            .iter()
            .find(|s| s.id == session_id && s.branch_id == branch.id && s.status == "active")
            .cloned()
            .ok_or_else(|| {
                AppError::Forbidden(
                    "Sesi meja tidak aktif atau sudah ditutup. Hubungi kasir untuk membuka sesi."
                        .into(),
                )
            })?;

        let provided_pin = payload.session_pin.as_deref().unwrap_or("");
        if provided_pin != session.session_pin {
            return Err(AppError::Forbidden(
                "PIN sesi meja tidak cocok. Periksa PIN 4 digit dari struk atau kasir.".into(),
            ));
        }

        resolved_table_label = Some(session.table_label);
    }

    // Build order items & calculate subtotal strictly from server menu & variant prices
    let mut built_items: Vec<OrderItem> = Vec::new();
    let mut subtotal: i64 = 0;
    let mut cheapest_unit: i64 = i64::MAX;
    let mut total_qty: i32 = 0;
    let mut max_prep_minutes: i32 = 3;

    // Track ingredient deductions to apply atomically after all items validate
    let mut stock_deductions: Vec<(Uuid, String, f64)> = Vec::new();
    let mut portion_deductions: Vec<(Uuid, i32)> = Vec::new();

    for input in &payload.items {
        if input.quantity <= 0 || input.quantity > 100 {
            return Err(AppError::BadRequest(
                "Jumlah item per menu harus antara 1 hingga 100 porsi".into(),
            ));
        }

        let menu = store
            .menus
            .iter()
            .find(|m| m.id == input.menu_id && m.tenant_id == branch.tenant_id)
            .cloned()
            .ok_or_else(|| AppError::NotFound("Menu tidak ditemukan pada merek ini".into()))?;

        let ov = store
            .branch_menu_overrides
            .iter()
            .find(|o| o.branch_id == branch.id && o.menu_id == menu.id);

        let (eff_avail, eff_portions) = compute_effective_stock(&store, branch.id, &menu, ov);
        if !eff_avail {
            return Err(AppError::BadRequest(format!(
                "Menu '{}' sedang HABIS (stok/bahan baku tidak mencukupi) di cabang {}",
                menu.name, branch.name
            )));
        }
        if let Some(rem) = eff_portions {
            if input.quantity > rem {
                return Err(AppError::BadRequest(format!(
                    "Stok '{}' hanya tersisa {} porsi lagi di cabang {}",
                    menu.name, rem, branch.name
                )));
            }
        }

        let base_unit = ov
            .and_then(|o| o.price_override)
            .unwrap_or(menu.base_price);

        let selected_vars = input.selected_variants.clone().unwrap_or_default();
        let mut variant_delta: i64 = 0;
        for sv in &selected_vars {
            if let Some(v) = menu.variants.iter().find(|v| v.option_name == *sv) {
                variant_delta += v.price_delta;
            }
        }

        let unit_price = base_unit + variant_delta;
        subtotal += unit_price * (input.quantity as i64);
        cheapest_unit = cheapest_unit.min(unit_price);
        total_qty += input.quantity;
        max_prep_minutes = max_prep_minutes.max(menu.prep_minutes);

        for spec in &menu.recipe_specs {
            stock_deductions.push((
                spec.ingredient_id,
                spec.ingredient_name.clone(),
                spec.quantity * (input.quantity as f64),
            ));
        }
        portion_deductions.push((menu.id, input.quantity));

        built_items.push(OrderItem {
            id: Uuid::new_v4(),
            menu_id: menu.id,
            menu_name: menu.name,
            station: menu.station,
            quantity: input.quantity,
            unit_price,
            selected_variants: selected_vars,
            allergy_note: input.allergy_note.clone().filter(|s| !s.trim().is_empty()),
            recipe_steps: menu.recipe_steps,
            recipe_specs: menu.recipe_specs,
            item_status: OrderStatus::Received,
        });
    }

    // Apply server-side promo if code provided
    let mut discount_amount: i64 = 0;
    let mut applied_promo_code: Option<String> = None;

    if let Some(code) = payload
        .promo_code
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let promo_idx = store
            .promos
            .iter()
            .position(|p| {
                p.tenant_id == branch.tenant_id
                    && p.code.eq_ignore_ascii_case(code)
                    && (p.branch_id.is_none() || p.branch_id == Some(branch.id))
            })
            .ok_or_else(|| AppError::BadRequest(format!("Kode promo '{}' tidak valid", code)))?;

        discount_amount = calculate_promo_discount(
            &store.promos[promo_idx],
            subtotal,
            if cheapest_unit == i64::MAX { 0 } else { cheapest_unit },
            total_qty,
        )?;
        store.promos[promo_idx].quota_used += 1;
        applied_promo_code = Some(store.promos[promo_idx].code.clone());
    }

    let net_subtotal = (subtotal - discount_amount).max(0);
    let service_charge =
        if payload.order_type == OrderType::Takeaway || branch.service_borne_by == "cafe" {
            0
        } else {
            (net_subtotal * branch.service_charge_bps as i64) / 10_000
        };
    let pbjt_tax = if branch.pbjt_borne_by == "cafe" {
        0
    } else {
        ((net_subtotal + service_charge) * branch.pbjt_rate_bps as i64) / 10_000
    };
    let grand_total = net_subtotal + service_charge + pbjt_tax;

    // Simple v1 ETA formula from master plan: active station queue * 2 mins + longest menu prep time
    let active_queue_count = store
        .orders
        .iter()
        .filter(|o| {
            o.branch_id == branch.id
                && matches!(o.status, OrderStatus::Received | OrderStatus::Preparing)
        })
        .count() as i32;
    let estimated_minutes = (active_queue_count * 2) + max_prep_minutes;

    let seq = store.order_seq;
    store.order_seq += 1;
    let prefix: String = branch
        .slug
        .chars()
        .take(3)
        .collect::<String>()
        .to_uppercase();
    let order_number = format!("{}-{}", prefix, seq);
    let now = Utc::now();

    let order = Order {
        id: Uuid::new_v4(),
        tenant_id: branch.tenant_id,
        branch_id: branch.id,
        table_session_id: payload.table_session_id,
        table_label: resolved_table_label.or_else(|| Some("Takeaway".into())),
        booking_id: payload.booking_id,
        order_number: order_number.clone(),
        order_type: payload.order_type,
        status: OrderStatus::Received,
        items: built_items,
        subtotal,
        discount_amount,
        service_charge,
        pbjt_tax,
        grand_total,
        estimated_minutes,
        promo_code: applied_promo_code,
        customer_note: payload.customer_note,
        payment_status: PaymentStatus::Pending,
        created_at: now,
        updated_at: now,
    };

    // Deduct ingredient stock automatically from menu recipes & log stock movements
    // Supports multi-branch matching (ID first, fallback to branch + ingredient name)
    for (ing_id, ing_name_hint, qty_used) in stock_deductions {
        let matched_idx = store
            .ingredients
            .iter()
            .position(|i| i.id == ing_id && i.branch_id == branch.id)
            .or_else(|| {
                store.ingredients.iter().position(|i| {
                    i.branch_id == branch.id && i.name.eq_ignore_ascii_case(ing_name_hint.trim())
                })
            });

        if let Some(i_idx) = matched_idx {
            let ing = &mut store.ingredients[i_idx];
            ing.current_stock = (ing.current_stock - qty_used).max(0.0);
            let actual_ing_id = ing.id;
            let ing_name = ing.name.clone();
            store.stock_movements.push(StockMovement {
                id: Uuid::new_v4(),
                tenant_id: branch.tenant_id,
                branch_id: branch.id,
                ingredient_id: actual_ing_id,
                ingredient_name: ing_name,
                movement_type: "sale_deduction".to_string(),
                quantity_delta: -qty_used,
                notes: Some(format!("Pengurangan otomatis resep order {}", order_number)),
                created_at: now,
            });
        }
    }

    // Decrement branch menu stock portions & increment 30d sales counter
    for (menu_id, qty) in portion_deductions {
        if let Some(ov) = store
            .branch_menu_overrides
            .iter_mut()
            .find(|o| o.branch_id == branch.id && o.menu_id == menu_id)
        {
            if let Some(ref mut portions) = ov.stock_portion {
                *portions = (*portions - qty).max(0);
                if *portions == 0 {
                    ov.is_available = false;
                }
            }
        }
        if let Some(menu) = store.menus.iter_mut().find(|m| m.id == menu_id) {
            menu.sales_30d += qty;
        }
    }

    store.orders.push(order.clone());
    drop(store);

    state
        .broadcast_branch(
            branch.id,
            WsEvent::OrderCreated {
                order_id: order.id,
                order_number: order.order_number.clone(),
                table_label: order.table_label.clone(),
                status: order.status.clone(),
                grand_total: order.grand_total,
            },
        )
        .await;

    // Also notify POS / Display TV / QR Meja so live portion counts & auto-86 badges update instantly
    state
        .broadcast_branch(
            branch.id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(order))
}

/// PATCH /orders/{order_id}/status — Kitchen KDS status transition (Staff JWT required)
pub async fn update_order_status(
    claims: Claims,
    Path(order_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpdateOrderStatusRequest>,
) -> AppResult<Json<Order>> {
    ensure_roles(
        &claims,
        &[
            RoleCode::Kitchen,
            RoleCode::Cashier,
            RoleCode::BranchManager,
            RoleCode::Owner,
        ],
    )?;
    let mut store = state.store.write().await;

    let idx = store
        .orders
        .iter()
        .position(|o| o.id == order_id)
        .ok_or_else(|| AppError::NotFound("Pesanan tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.orders[idx].tenant_id)?;

    store.orders[idx].status = payload.status.clone();
    store.orders[idx].updated_at = Utc::now();
    for item in &mut store.orders[idx].items {
        item.item_status = payload.status.clone();
    }

    let updated = store.orders[idx].clone();
    drop(store);

    state
        .broadcast_branch(
            updated.branch_id,
            WsEvent::OrderStatusUpdated {
                order_id: updated.id,
                order_number: updated.order_number.clone(),
                status: updated.status.clone(),
            },
        )
        .await;

    Ok(Json(updated))
}

/// POST /orders/{order_id}/void — Manager/Owner approval required + Audit Log
pub async fn void_order(
    claims: Claims,
    Path(order_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<VoidOrderRequest>,
) -> AppResult<Json<Order>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;

    let mut store = state.store.write().await;
    let idx = store
        .orders
        .iter()
        .position(|o| o.id == order_id)
        .ok_or_else(|| AppError::NotFound("Pesanan tidak ditemukan".into()))?;

    ensure_tenant_access(&claims, store.orders[idx].tenant_id)?;

    let prev_status = store.orders[idx].status.clone();
    store.orders[idx].status = OrderStatus::Cancelled;
    store.orders[idx].updated_at = Utc::now();
    let voided = store.orders[idx].clone();

    // If order is voided BEFORE kitchen starts preparing, restore recipe ingredients automatically!
    let mut restored_any = false;
    if prev_status == OrderStatus::Received {
        let now = Utc::now();
        for item in &voided.items {
            for spec in &item.recipe_specs {
                let restore_qty = spec.quantity * (item.quantity as f64);
                if restore_qty <= 0.0 {
                    continue;
                }
                let matched_idx = store
                    .ingredients
                    .iter()
                    .position(|i| i.id == spec.ingredient_id && i.branch_id == voided.branch_id)
                    .or_else(|| {
                        store.ingredients.iter().position(|i| {
                            i.branch_id == voided.branch_id
                                && i.name.eq_ignore_ascii_case(spec.ingredient_name.trim())
                        })
                    });

                if let Some(i_idx) = matched_idx {
                    let ing = &mut store.ingredients[i_idx];
                    ing.current_stock += restore_qty;
                    let actual_id = ing.id;
                    let ing_name = ing.name.clone();
                    store.stock_movements.push(StockMovement {
                        id: Uuid::new_v4(),
                        tenant_id: voided.tenant_id,
                        branch_id: voided.branch_id,
                        ingredient_id: actual_id,
                        ingredient_name: ing_name,
                        movement_type: "void_restoration".to_string(),
                        quantity_delta: restore_qty,
                        notes: Some(format!(
                            "Pengembalian otomatis bahan dari void order {} (belum dimasak)",
                            voided.order_number
                        )),
                        created_at: now,
                    });
                    restored_any = true;
                }
            }
        }
    }

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id: voided.tenant_id,
        branch_id: Some(voided.branch_id),
        actor_name: claims.full_name,
        action: "order_void".to_string(),
        entity_type: "order".to_string(),
        entity_id: Some(voided.id),
        details: format!(
            "Void order {} (Rp{}) — Alasan: {}{}",
            voided.order_number,
            voided.grand_total,
            payload.reason,
            if restored_any {
                " • Bahan baku dikembalikan otomatis"
            } else {
                ""
            }
        ),
        created_at: Utc::now(),
    });
    drop(store);

    if restored_any {
        state
            .broadcast_branch(
                voided.branch_id,
                WsEvent::CatalogUpdated {
                    kind: "menu".into(),
                },
            )
            .await;
    }

    Ok(Json(voided))
}
