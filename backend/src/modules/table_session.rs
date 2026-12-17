use axum::{
    extract::{Path, State},
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{Branch, CafeTable, Order, TableSession, TableStatus, Tenant, WsEvent};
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
