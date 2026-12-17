use axum::{
    extract::{Path, State},
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{
    Branch, CafeTable, MerchantTier, Order, OrderItem, OrderStatus, OrderType, Payment,
    PaymentMethod, PaymentStatus, TableSession, TableStatus, Tenant, WsEvent,
};
use crate::modules::payment::compute_qris_mdr;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct OpenTableSessionRequest {
    pub branch_id: Uuid,
    pub table_id: Uuid,
    pub guest_count: i32,
}

#[derive(Debug, Deserialize)]
pub struct CallWaiterRequest {
    pub message: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SettleTableSessionRequest {
    pub method: String, // "cash" | "qris"
    pub cash_received: Option<i64>,
    pub close_table: Option<bool>,
    pub provider: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TableActiveBillResponse {
    pub table: CafeTable,
    pub active_session: Option<TableSession>,
    pub orders: Vec<Order>,
    pub unpaid_orders_count: usize,
    pub unpaid_subtotal: i64,
    pub unpaid_discount: i64,
    pub unpaid_service_charge: i64,
    pub unpaid_tax: i64,
    pub unpaid_total: i64,
    pub paid_total: i64,
}

#[derive(Debug, Serialize)]
pub struct SettleTableSessionResponse {
    pub session_id: Uuid,
    pub table_id: Uuid,
    pub table_label: String,
    pub settled_order_ids: Vec<Uuid>,
    pub combined_order: Order,
    pub total_paid: i64,
    pub cash_received: i64,
    pub change_amount: i64,
    pub table_closed: bool,
    pub qris_payment: Option<Payment>,
}

#[derive(Debug, Serialize)]
pub struct PublicTableBootstrapResponse {
    pub tenant: Tenant,
    pub branch: Branch,
    pub table: CafeTable,
    pub active_session: Option<TableSession>,
    pub orders: Vec<Order>,
    pub unpaid_total: i64,
}

/// GET /branches/{branch_id}/tables
pub async fn list_branch_tables(
    Path(branch_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<CafeTable>>> {
    let store = state.store.read().await;
    let tables = store
        .tables
        .iter()
        .filter(|t| t.branch_id == branch_id)
        .cloned()
        .collect();
    Ok(Json(tables))
}

/// POST /table-sessions — Opens an active table session with a 4-digit PIN
pub async fn open_table_session(
    State(state): State<AppState>,
    Json(payload): Json<OpenTableSessionRequest>,
) -> AppResult<Json<TableSession>> {
    if payload.guest_count <= 0 {
        return Err(AppError::BadRequest("Jumlah tamu harus lebih dari 0".into()));
    }

    let mut store = state.store.write().await;

    let table_idx = store
        .tables
        .iter()
        .position(|t| t.id == payload.table_id && t.branch_id == payload.branch_id)
        .ok_or_else(|| AppError::NotFound("Meja tidak ditemukan pada cabang ini".into()))?;

    // Check if an active session already exists for this table
    if let Some(existing) = store
        .table_sessions
        .iter()
        .find(|s| s.table_id == payload.table_id && s.status == "active")
    {
        return Ok(Json(existing.clone()));
    }

    let table = &mut store.tables[table_idx];
    table.status = TableStatus::Occupied;
    let tenant_id = table.tenant_id;
    let table_code = table.code.clone();
    let table_label = table.label.clone();

    // Generate deterministic-looking 4-digit PIN from UUID bytes
    let raw = Uuid::new_v4().as_u128();
    let pin = format!("{:04}", (raw % 9000) + 1000);

    let session = TableSession {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: payload.branch_id,
        table_id: payload.table_id,
        table_code: table_code.clone(),
        table_label,
        session_pin: pin,
        guest_count: payload.guest_count,
        status: "active".to_string(),
        opened_at: Utc::now(),
        closed_at: None,
    };

    store.table_sessions.push(session.clone());
    drop(store);

    state
        .broadcast_branch(
            payload.branch_id,
            WsEvent::TableStatusUpdated {
                table_id: payload.table_id,
                table_code,
                status: TableStatus::Occupied,
            },
        )
        .await;

    Ok(Json(session))
}

/// GET /public/{cafe_slug}/{branch_slug}/tables/{table_code}
pub async fn get_public_table_session(
    Path((cafe_slug, branch_slug, table_code)): Path<(String, String, String)>,
    State(state): State<AppState>,
) -> AppResult<Json<PublicTableBootstrapResponse>> {
    let store = state.store.read().await;

    let resolved_cafe = if cafe_slug == "kopi-botani" {
        "pendopo-coffee"
    } else {
        cafe_slug.as_str()
    };
    let resolved_branch = if branch_slug == "kemang" {
        "purwakarta"
    } else {
        branch_slug.as_str()
    };

    let tenant = store
        .tenants
        .iter()
        .find(|t| t.slug == resolved_cafe && t.is_active)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Kafe tidak ditemukan".into()))?;

    let branch = store
        .branches
        .iter()
        .find(|b| b.tenant_id == tenant.id && b.slug == resolved_branch)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Cabang tidak ditemukan".into()))?;

    let table = store
        .tables
        .iter()
        .find(|t| t.branch_id == branch.id && t.code.eq_ignore_ascii_case(&table_code))
        .cloned()
        .ok_or_else(|| AppError::NotFound(format!("Meja '{}' tidak ditemukan", table_code)))?;

    let active_session = store
        .table_sessions
        .iter()
        .find(|s| s.table_id == table.id && s.status == "active")
        .cloned();

    let orders: Vec<Order> = match &active_session {
        Some(sess) => store
            .orders
            .iter()
            .filter(|o| o.table_session_id == Some(sess.id))
            .cloned()
            .collect(),
        None => vec![],
    };

    let unpaid_total = orders
        .iter()
        .filter(|o| o.payment_status != crate::models::PaymentStatus::Paid)
        .map(|o| o.grand_total)
        .sum();

    Ok(Json(PublicTableBootstrapResponse {
        tenant,
        branch,
        table,
        active_session,
        orders,
        unpaid_total,
    }))
}

/// POST /table-sessions/{session_id}/call-waiter
pub async fn call_waiter(
    Path(session_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<CallWaiterRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let store = state.store.read().await;
    let session = store
        .table_sessions
        .iter()
        .find(|s| s.id == session_id && s.status == "active")
        .cloned()
        .ok_or_else(|| AppError::NotFound("Sesi meja aktif tidak ditemukan".into()))?;
    drop(store);

    let msg = payload
        .message
        .unwrap_or_else(|| "Tamu memanggil pelayan ke meja".to_string());

    state
        .broadcast_branch(
            session.branch_id,
            WsEvent::WaiterCalled {
                table_code: session.table_code.clone(),
                table_label: session.table_label.clone(),
                message: msg.clone(),
                timestamp: Utc::now(),
            },
        )
        .await;

    Ok(Json(serde_json::json!({
        "ok": true,
        "table_label": session.table_label,
        "message": msg
    })))
}

/// POST /table-sessions/{session_id}/close
pub async fn close_table_session(
    Path(session_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<TableSession>> {
    let mut store = state.store.write().await;

    let sess_idx = store
        .table_sessions
        .iter()
        .position(|s| s.id == session_id && s.status == "active")
        .ok_or_else(|| AppError::NotFound("Sesi meja aktif tidak ditemukan".into()))?;

    let table_id = store.table_sessions[sess_idx].table_id;
    let branch_id = store.table_sessions[sess_idx].branch_id;
    let table_code = store.table_sessions[sess_idx].table_code.clone();

    store.table_sessions[sess_idx].status = "closed".to_string();
    store.table_sessions[sess_idx].closed_at = Some(Utc::now());
    let closed = store.table_sessions[sess_idx].clone();

    if let Some(table) = store.tables.iter_mut().find(|t| t.id == table_id) {
        table.status = TableStatus::Available;
    }
    drop(store);

    state
        .broadcast_branch(
            branch_id,
            WsEvent::TableStatusUpdated {
                table_id,
                table_code,
                status: TableStatus::Available,
            },
        )
        .await;

    Ok(Json(closed))
}

/// GET /branches/{branch_id}/tables/{table_id}/active-bill — Returns active session, all session orders & unpaid bill totals
pub async fn get_table_active_bill(
    Path((branch_id, table_id)): Path<(Uuid, Uuid)>,
    State(state): State<AppState>,
) -> AppResult<Json<TableActiveBillResponse>> {
    let store = state.store.read().await;

    let table = store
        .tables
        .iter()
        .find(|t| t.id == table_id && t.branch_id == branch_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Meja tidak ditemukan pada cabang ini".into()))?;

    let active_session = store
        .table_sessions
        .iter()
        .find(|s| s.table_id == table.id && s.branch_id == branch_id && s.status == "active")
        .cloned();

    let mut orders: Vec<Order> = match &active_session {
        Some(sess) => store
            .orders
            .iter()
            .filter(|o| {
                o.table_session_id == Some(sess.id)
                    && o.status != OrderStatus::Cancelled
                    && o.status != OrderStatus::Refunded
            })
            .cloned()
            .collect(),
        None => vec![],
    };

    // Sort oldest -> newest so cashier sees chronological order rounds (#1, #2, #3...)
    orders.sort_by(|a, b| a.created_at.cmp(&b.created_at));

    let mut unpaid_orders_count = 0usize;
    let mut unpaid_subtotal = 0i64;
    let mut unpaid_discount = 0i64;
    let mut unpaid_service_charge = 0i64;
    let mut unpaid_tax = 0i64;
    let mut unpaid_total = 0i64;
    let mut paid_total = 0i64;

    for ord in &orders {
        if ord.payment_status == PaymentStatus::Paid {
            paid_total += ord.grand_total;
        } else {
            unpaid_orders_count += 1;
            unpaid_subtotal += ord.subtotal;
            unpaid_discount += ord.discount_amount;
            unpaid_service_charge += ord.service_charge;
            unpaid_tax += ord.pbjt_tax;
            unpaid_total += ord.grand_total;
        }
    }

    Ok(Json(TableActiveBillResponse {
        table,
        active_session,
        orders,
        unpaid_orders_count,
        unpaid_subtotal,
        unpaid_discount,
        unpaid_service_charge,
        unpaid_tax,
        unpaid_total,
        paid_total,
    }))
}

/// POST /table-sessions/{session_id}/settle — Settles ALL unpaid orders in a table session (Combined Bill / 1 Thermal Receipt)
pub async fn settle_table_session(
    Path(session_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<SettleTableSessionRequest>,
) -> AppResult<Json<SettleTableSessionResponse>> {
    let method_norm = payload.method.trim().to_lowercase();
    if method_norm != "cash" && method_norm != "qris" {
        return Err(AppError::BadRequest(
            "Metode pembayaran harus 'cash' atau 'qris'".into(),
        ));
    }

    let mut store = state.store.write().await;

    let sess_idx = store
        .table_sessions
        .iter()
        .position(|s| s.id == session_id && s.status == "active")
        .ok_or_else(|| AppError::NotFound("Sesi meja aktif tidak ditemukan".into()))?;

    let session = store.table_sessions[sess_idx].clone();

    let unpaid_indices: Vec<usize> = store
        .orders
        .iter()
        .enumerate()
        .filter(|(_, o)| {
            o.table_session_id == Some(session.id)
                && o.status != OrderStatus::Cancelled
                && o.status != OrderStatus::Refunded
                && o.payment_status != PaymentStatus::Paid
        })
        .map(|(idx, _)| idx)
        .collect();

    if unpaid_indices.is_empty() {
        return Err(AppError::Conflict(
            "Tidak ada tagihan belum lunas pada meja ini".into(),
        ));
    }

    let mut combined_items: Vec<OrderItem> = Vec::new();
    let mut subtotal = 0i64;
    let mut discount_amount = 0i64;
    let mut service_charge = 0i64;
    let mut pbjt_tax = 0i64;
    let mut grand_total = 0i64;
    let mut settled_order_ids: Vec<Uuid> = Vec::new();

    for &idx in &unpaid_indices {
        let ord = &store.orders[idx];
        settled_order_ids.push(ord.id);
        subtotal += ord.subtotal;
        discount_amount += ord.discount_amount;
        service_charge += ord.service_charge;
        pbjt_tax += ord.pbjt_tax;
        grand_total += ord.grand_total;
        for item in &ord.items {
            combined_items.push(item.clone());
        }
    }

    let now = Utc::now();
    let bill_number = format!(
        "BILL-{}-{}",
        session.table_code,
        now.format("%H%M%S")
    );

    let first_order_id = store.orders[unpaid_indices[0]].id;

    let mut combined_order = Order {
        id: first_order_id,
        tenant_id: session.tenant_id,
        branch_id: session.branch_id,
        table_session_id: Some(session.id),
        booking_id: None,
        order_number: bill_number.clone(),
        order_type: OrderType::DineIn,
        table_label: Some(session.table_label.clone()),
        status: OrderStatus::Served,
        payment_status: if method_norm == "cash" {
            PaymentStatus::Paid
        } else {
            PaymentStatus::Pending
        },
        subtotal,
        discount_amount,
        service_charge,
        pbjt_tax,
        grand_total,
        estimated_minutes: 0,
        promo_code: None,
        customer_note: Some(format!("Gabungan {} order Open Bill", unpaid_indices.len())),
        items: combined_items,
        created_at: now,
        updated_at: now,
    };

    if method_norm == "cash" {
        let cash_received = payload.cash_received.unwrap_or(grand_total);
        if cash_received < grand_total {
            return Err(AppError::BadRequest(format!(
                "Uang tunai kurang. Total tagihan gabungan Rp{}",
                grand_total
            )));
        }

        let mut broadcast_payments: Vec<(Uuid, Uuid, i64)> = Vec::new();
        for &idx in &unpaid_indices {
            store.orders[idx].payment_status = PaymentStatus::Paid;
            store.orders[idx].updated_at = now;
            let ord_id = store.orders[idx].id;
            let ord_num = store.orders[idx].order_number.clone();
            let ord_total = store.orders[idx].grand_total;

            let pay = Payment {
                id: Uuid::new_v4(),
                tenant_id: session.tenant_id,
                branch_id: session.branch_id,
                order_id: ord_id,
                method: PaymentMethod::Cash,
                provider: "cash".to_string(),
                external_ref: format!("CASH-TAB-{}", ord_num),
                qris_payload: None,
                amount: ord_total,
                mdr_fee: 0,
                status: PaymentStatus::Paid,
                paid_at: Some(now),
                created_at: now,
            };
            broadcast_payments.push((ord_id, pay.id, ord_total));
            store.payments.push(pay);
        }

        if let Some(shift) = store
            .shifts
            .iter_mut()
            .find(|s| s.branch_id == session.branch_id && s.status == "open")
        {
            shift.expected_cash += grand_total;
        }

        let mut table_closed = false;
        if payload.close_table.unwrap_or(false) {
            store.table_sessions[sess_idx].status = "closed".to_string();
            store.table_sessions[sess_idx].closed_at = Some(now);
            if let Some(table) = store.tables.iter_mut().find(|t| t.id == session.table_id) {
                table.status = TableStatus::Available;
            }
            table_closed = true;
        }

        drop(store);

        for (ord_id, pay_id, amt) in broadcast_payments {
            state
                .broadcast_branch(
                    session.branch_id,
                    WsEvent::PaymentPaid {
                        order_id: ord_id,
                        payment_id: pay_id,
                        method: PaymentMethod::Cash,
                        amount: amt,
                    },
                )
                .await;
        }

        if table_closed {
            state
                .broadcast_branch(
                    session.branch_id,
                    WsEvent::TableStatusUpdated {
                        table_id: session.table_id,
                        table_code: session.table_code.clone(),
                        status: TableStatus::Available,
                    },
                )
                .await;
        }

        combined_order.payment_status = PaymentStatus::Paid;

        return Ok(Json(SettleTableSessionResponse {
            session_id: session.id,
            table_id: session.table_id,
            table_label: session.table_label,
            settled_order_ids,
            combined_order,
            total_paid: grand_total,
            cash_received,
            change_amount: cash_received - grand_total,
            table_closed,
            qris_payment: None,
        }));
    }

    // QRIS Combined Settlement
    let tier = store
        .tenants
        .iter()
        .find(|t| t.id == session.tenant_id)
        .map(|t| t.merchant_tier.clone())
        .unwrap_or(MerchantTier::Micro);

    let mdr_fee = compute_qris_mdr(&tier, grand_total);
    let external_ref = format!(
        "QRIS-TAB-{}-{}",
        session.table_code,
        &Uuid::new_v4().to_string()[..8]
    );
    let provider = payload.provider.unwrap_or_else(|| "midtrans".to_string());
    let qris_payload = format!(
        "00020101021226570014ID.CO.QRIS.WWW0215ID10260000482152045812530336054{:02}{}5802ID5919PENDOPO COFFEE PWK6010PURWAKARTA62200116{}6304A1B2",
        grand_total.to_string().len(),
        grand_total,
        external_ref
    );

    let payment = Payment {
        id: Uuid::new_v4(),
        tenant_id: session.tenant_id,
        branch_id: session.branch_id,
        order_id: first_order_id,
        method: PaymentMethod::Qris,
        provider,
        external_ref,
        qris_payload: Some(qris_payload),
        amount: grand_total,
        mdr_fee,
        status: PaymentStatus::Pending,
        paid_at: None,
        created_at: now,
    };

    store.payments.push(payment.clone());

    Ok(Json(SettleTableSessionResponse {
        session_id: session.id,
        table_id: session.table_id,
        table_label: session.table_label,
        settled_order_ids,
        combined_order,
        total_paid: grand_total,
        cash_received: grand_total,
        change_amount: 0,
        table_closed: false,
        qris_payment: Some(payment),
    }))
}
