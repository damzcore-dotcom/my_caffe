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
pub struct BranchInventoryResponse {
    pub ingredients: Vec<Ingredient>,
    pub critical_count: usize,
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

    let mut recent_movements: Vec<StockMovement> = store
        .stock_movements
        .iter()
        .filter(|m| m.branch_id == branch_id)
        .cloned()
        .collect();
    recent_movements.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    recent_movements.truncate(20);

    Ok(Json(BranchInventoryResponse {
        ingredients,
        critical_count,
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
