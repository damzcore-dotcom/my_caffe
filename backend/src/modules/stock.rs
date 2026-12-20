use axum::{
    extract::{Path, State},
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{AuditLog, Ingredient, RoleCode, Shift, StockMovement, WsEvent};
use crate::modules::auth::{ensure_roles, ensure_tenant_access, Claims};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct IngredientUsageSummary {
    pub ingredient_id: Uuid,
    pub used_today: f64,
    pub linked_menu_count: usize,
    pub linked_menu_names: Vec<String>,
    pub stock_value_idr: i64,
}

#[derive(Debug, Serialize)]
pub struct BranchInventoryResponse {
    pub ingredients: Vec<Ingredient>,
    pub critical_count: usize,
    pub total_inventory_value_idr: i64,
    pub usage_summaries: Vec<IngredientUsageSummary>,
    pub recent_movements: Vec<StockMovement>,
}

#[derive(Debug, Deserialize)]
pub struct CreateIngredientRequest {
    pub name: String,
    pub unit: String,
    pub current_stock: f64,
    pub min_threshold: f64,
    pub unit_cost: i64,
}

#[derive(Debug, Deserialize)]
pub struct UpdateIngredientRequest {
    pub name: Option<String>,
    pub unit: Option<String>,
    pub min_threshold: Option<f64>,
    pub unit_cost: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct RecordStockMovementRequest {
    pub ingredient_id: Uuid,
    pub movement_type: String, // purchase | waste | transfer_in | transfer_out | opname_adjustment
    pub quantity_delta: f64,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CloseShiftRequest {
    pub actual_cash: i64,
}

#[derive(Debug, Serialize)]
pub struct CloseShiftResponse {
    pub shift: Shift,
    pub cash_variance: i64,
}

/// GET /branches/{branch_id}/inventory
pub async fn get_branch_inventory(
    claims: Claims,
    Path(branch_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<BranchInventoryResponse>> {
    ensure_roles(
        &claims,
        &[
            RoleCode::Owner,
            RoleCode::BranchManager,
            RoleCode::Kitchen,
            RoleCode::Cashier,
        ],
    )?;
    let store = state.store.read().await;
    let branch = store
        .branches
        .iter()
        .find(|b| b.id == branch_id)
        .ok_or_else(|| AppError::NotFound("Cabang tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, branch.tenant_id)?;
    let ingredients: Vec<Ingredient> = store
        .ingredients
        .iter()
        .filter(|i| i.branch_id == branch_id)
        .cloned()
        .collect();

    let critical_count = ingredients
        .iter()
        .filter(|i| i.current_stock <= i.min_threshold)
        .count();

    let today_date = Utc::now().date_naive();
    let mut total_inventory_value_idr: i64 = 0;
    let mut usage_summaries: Vec<IngredientUsageSummary> = Vec::with_capacity(ingredients.len());

    for ing in &ingredients {
        let stock_val = (ing.current_stock * ing.unit_cost as f64).round().max(0.0) as i64;
        total_inventory_value_idr += stock_val;

        let used_today: f64 = store
            .stock_movements
            .iter()
            .filter(|m| {
                m.branch_id == branch_id
                    && m.ingredient_id == ing.id
                    && m.movement_type == "sale_deduction"
                    && m.created_at.date_naive() == today_date
            })
            .map(|m| m.quantity_delta.abs())
            .sum();

        let linked_menu_names: Vec<String> = store
            .menus
            .iter()
            .filter(|m| {
                m.tenant_id == branch.tenant_id
                    && m.recipe_specs.iter().any(|s| {
                        s.ingredient_id == ing.id
                            || s.ingredient_name.eq_ignore_ascii_case(ing.name.trim())
                    })
            })
            .map(|m| m.name.clone())
            .collect();

        usage_summaries.push(IngredientUsageSummary {
            ingredient_id: ing.id,
            used_today,
            linked_menu_count: linked_menu_names.len(),
            linked_menu_names,
            stock_value_idr: stock_val,
        });
    }

    let mut recent_movements: Vec<StockMovement> = store
        .stock_movements
        .iter()
        .filter(|m| m.branch_id == branch_id)
        .cloned()
        .collect();
    recent_movements.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    recent_movements.truncate(50);

    Ok(Json(BranchInventoryResponse {
        ingredients,
        critical_count,
        total_inventory_value_idr,
        usage_summaries,
        recent_movements,
    }))
}

/// POST /branches/{branch_id}/ingredients — Add a new tracked ingredient
pub async fn create_ingredient(
    claims: Claims,
    Path(branch_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<CreateIngredientRequest>,
) -> AppResult<Json<Ingredient>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    if payload.name.trim().is_empty() {
        return Err(AppError::BadRequest("Nama bahan baku wajib diisi".into()));
    }
    if !payload.current_stock.is_finite() || !payload.min_threshold.is_finite() {
        return Err(AppError::BadRequest(
            "Nilai stok dan batas minimum harus angka valid".into(),
        ));
    }
    let mut store = state.store.write().await;
    let branch = store
        .branches
        .iter()
        .find(|b| b.id == branch_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Cabang tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, branch.tenant_id)?;

    let ing = Ingredient {
        id: Uuid::new_v4(),
        tenant_id: branch.tenant_id,
        branch_id,
        name: payload.name.trim().to_string(),
        unit: payload.unit.trim().to_string(),
        current_stock: payload.current_stock.max(0.0),
        min_threshold: payload.min_threshold.max(0.0),
        unit_cost: payload.unit_cost.max(0),
    };
    store.ingredients.push(ing.clone());
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id: branch.tenant_id,
        branch_id: Some(branch_id),
        actor_name: claims.full_name,
        action: "ingredient_created".into(),
        entity_type: "ingredient".into(),
        entity_id: Some(ing.id),
        details: format!(
            "Bahan baku '{}' ditambahkan ({:.1} {}, min {:.1})",
            ing.name, ing.current_stock, ing.unit, ing.min_threshold
        ),
        created_at: Utc::now(),
    });
    Ok(Json(ing))
}

/// PATCH /branches/{branch_id}/ingredients/{ingredient_id} — Edit ingredient cost/unit/threshold & sync linked menu HPP
pub async fn update_ingredient(
    claims: Claims,
    Path((branch_id, ingredient_id)): Path<(Uuid, Uuid)>,
    State(state): State<AppState>,
    Json(payload): Json<UpdateIngredientRequest>,
) -> AppResult<Json<Ingredient>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let mut store = state.store.write().await;

    let idx = store
        .ingredients
        .iter()
        .position(|i| i.id == ingredient_id && i.branch_id == branch_id)
        .ok_or_else(|| AppError::NotFound("Bahan baku tidak ditemukan".into()))?;
    let tenant_id = store.ingredients[idx].tenant_id;
    ensure_tenant_access(&claims, tenant_id)?;

    let old_name = store.ingredients[idx].name.clone();
    if let Some(v) = payload.name {
        if !v.trim().is_empty() {
            store.ingredients[idx].name = v.trim().to_string();
        }
    }
    if let Some(v) = payload.unit {
        if !v.trim().is_empty() {
            store.ingredients[idx].unit = v.trim().to_string();
        }
    }
    if let Some(v) = payload.min_threshold {
        if !v.is_finite() || v < 0.0 {
            return Err(AppError::BadRequest(
                "Batas minimum stok harus angka non-negatif valid".into(),
            ));
        }
        store.ingredients[idx].min_threshold = v;
    }
    if let Some(v) = payload.unit_cost {
        store.ingredients[idx].unit_cost = v.max(0);
    }

    let updated = store.ingredients[idx].clone();

    // Sync updated ingredient name/unit & auto-recalculate HPP for all linked menus
    let branch_ingredients: Vec<Ingredient> = store
        .ingredients
        .iter()
        .filter(|i| i.branch_id == branch_id)
        .cloned()
        .collect();

    for m in store
        .menus
        .iter_mut()
        .filter(|m| m.tenant_id == tenant_id && !m.recipe_specs.is_empty())
    {
        let mut touched = false;
        for spec in &mut m.recipe_specs {
            if spec.ingredient_id == updated.id
                || spec.ingredient_name.eq_ignore_ascii_case(old_name.trim())
            {
                spec.ingredient_name = updated.name.clone();
                spec.unit = updated.unit.clone();
                touched = true;
            }
        }
        if touched {
            let new_hpp: f64 = m
                .recipe_specs
                .iter()
                .filter_map(|s| {
                    branch_ingredients
                        .iter()
                        .find(|i| {
                            i.id == s.ingredient_id
                                || i.name.eq_ignore_ascii_case(s.ingredient_name.trim())
                        })
                        .map(|i| (i.unit_cost as f64) * s.quantity)
                })
                .sum();
            if new_hpp > 0.0 {
                m.cost_of_goods = new_hpp.round() as i64;
            }
        }
    }

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: Some(branch_id),
        actor_name: claims.full_name,
        action: "ingredient_updated".into(),
        entity_type: "ingredient".into(),
        entity_id: Some(updated.id),
        details: format!(
            "Bahan '{}' diperbarui (unit: {}, min: {:.1}, harga modal: Rp{}/{})",
            updated.name, updated.unit, updated.min_threshold, updated.unit_cost, updated.unit
        ),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_branch(
            branch_id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(updated))
}

/// POST /branches/{branch_id}/stock-movements — Adjust ingredient stock & broadcast real-time menu availability update
pub async fn record_stock_movement(
    claims: Claims,
    Path(branch_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<RecordStockMovementRequest>,
) -> AppResult<Json<Ingredient>> {
    ensure_roles(
        &claims,
        &[RoleCode::Owner, RoleCode::BranchManager, RoleCode::Kitchen],
    )?;
    if !payload.quantity_delta.is_finite() || payload.quantity_delta == 0.0 {
        return Err(AppError::BadRequest(
            "Jumlah pergerakan stok harus angka valid dan tidak nol".into(),
        ));
    }
    let mtype = payload.movement_type.trim();
    if !matches!(
        mtype,
        "purchase" | "waste" | "opname_adjustment" | "transfer_in" | "transfer_out"
    ) {
        return Err(AppError::BadRequest(
            "Tipe pergerakan stok tidak valid".into(),
        ));
    }
    if matches!(mtype, "purchase" | "transfer_in") && payload.quantity_delta < 0.0 {
        return Err(AppError::BadRequest(
            "Pembelian / transfer masuk harus bernilai positif".into(),
        ));
    }
    if matches!(mtype, "waste" | "transfer_out") && payload.quantity_delta > 0.0 {
        return Err(AppError::BadRequest(
            "Waste / transfer keluar harus bernilai negatif".into(),
        ));
    }
    let mut store = state.store.write().await;

    let idx = store
        .ingredients
        .iter()
        .position(|i| i.id == payload.ingredient_id && i.branch_id == branch_id)
        .ok_or_else(|| AppError::NotFound("Bahan baku tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.ingredients[idx].tenant_id)?;

    let new_stock = (store.ingredients[idx].current_stock + payload.quantity_delta).max(0.0);
    store.ingredients[idx].current_stock = new_stock;
    let updated = store.ingredients[idx].clone();

    let now = Utc::now();
    store.stock_movements.push(StockMovement {
        id: Uuid::new_v4(),
        tenant_id: updated.tenant_id,
        branch_id,
        ingredient_id: updated.id,
        ingredient_name: updated.name.clone(),
        movement_type: payload.movement_type.clone(),
        quantity_delta: payload.quantity_delta,
        notes: payload.notes.clone(),
        created_at: now,
    });

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id: updated.tenant_id,
        branch_id: Some(branch_id),
        actor_name: claims.full_name,
        action: format!("stock_{}", payload.movement_type),
        entity_type: "ingredient".into(),
        entity_id: Some(updated.id),
        details: format!(
            "{} ({:+.1} {}) -> sisa {:.1} {}",
            updated.name, payload.quantity_delta, updated.unit, updated.current_stock, updated.unit
        ),
        created_at: now,
    });
    drop(store);

    // Notify POS, KDS, QR Meja, and Display TV immediately when ingredient stock changes!
    state
        .broadcast_branch(
            branch_id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(updated))
}

/// GET /branches/{branch_id}/shifts/current
pub async fn get_current_shift(
    claims: Claims,
    Path(branch_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<Option<Shift>>> {
    ensure_roles(
        &claims,
        &[RoleCode::Cashier, RoleCode::BranchManager, RoleCode::Owner],
    )?;
    let store = state.store.read().await;
    let branch = store
        .branches
        .iter()
        .find(|b| b.id == branch_id)
        .ok_or_else(|| AppError::NotFound("Cabang tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, branch.tenant_id)?;
    let shift = store
        .shifts
        .iter()
        .find(|s| s.branch_id == branch_id && s.status == "open")
        .cloned();
    Ok(Json(shift))
}

/// POST /branches/{branch_id}/shifts/close
pub async fn close_current_shift(
    claims: Claims,
    Path(branch_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<CloseShiftRequest>,
) -> AppResult<Json<CloseShiftResponse>> {
    ensure_roles(
        &claims,
        &[RoleCode::Cashier, RoleCode::BranchManager, RoleCode::Owner],
    )?;
    if payload.actual_cash < 0 {
        return Err(AppError::BadRequest(
            "Kas aktual penutupan shift tidak boleh negatif".into(),
        ));
    }
    let mut store = state.store.write().await;

    let idx = store
        .shifts
        .iter()
        .position(|s| s.branch_id == branch_id && s.status == "open")
        .ok_or_else(|| AppError::NotFound("Tidak ada shift kasir yang sedang buka".into()))?;
    ensure_tenant_access(&claims, store.shifts[idx].tenant_id)?;

    let expected = store.shifts[idx].expected_cash;
    let variance = payload.actual_cash - expected;
    store.shifts[idx].actual_cash = Some(payload.actual_cash);
    store.shifts[idx].status = "closed".to_string();
    store.shifts[idx].closed_at = Some(Utc::now());
    let closed = store.shifts[idx].clone();

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id: closed.tenant_id,
        branch_id: Some(branch_id),
        actor_name: closed.cashier_name.clone(),
        action: "shift_closed".into(),
        entity_type: "shift".into(),
        entity_id: Some(closed.id),
        details: format!(
            "Tutup shift: Kas ekspektasi Rp{}, kas aktual Rp{} (selisih Rp{})",
            expected, payload.actual_cash, variance
        ),
        created_at: Utc::now(),
    });

    Ok(Json(CloseShiftResponse {
        shift: closed,
        cash_variance: variance,
    }))
}
