use axum::{
    extract::{Path, State},
    Json,
};
use chrono::Utc;
use serde::Deserialize;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{AuditLog, Promo, PromoType, RoleCode};
use crate::modules::auth::{ensure_roles, ensure_tenant_access, Claims};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct CreatePromoRequest {
    pub branch_id: Option<Uuid>,
    pub code: String,
    pub name: String,
    pub promo_type: PromoType,
    pub discount_value: i64,
    pub min_spend: i64,
    pub quota_total: Option<i32>,
    pub stackable: Option<bool>,
}

/// GET /admin/promos — List all promos (active & inactive) for current tenant
pub async fn list_admin_promos(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<Promo>>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let store = state.store.read().await;
    let promos = store
        .promos
        .iter()
        .filter(|p| p.tenant_id == tenant_id)
        .cloned()
        .collect();
    Ok(Json(promos))
}

/// POST /admin/promos — Create new promo / voucher
pub async fn create_promo(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<CreatePromoRequest>,
) -> AppResult<Json<Promo>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let code = payload.code.trim().to_uppercase();
    if code.is_empty() || payload.name.trim().is_empty() {
        return Err(AppError::BadRequest("Kode dan nama promo wajib diisi".into()));
    }
    if payload.discount_value < 0 {
        return Err(AppError::BadRequest("Nilai diskon tidak boleh negatif".into()));
    }
    if matches!(payload.promo_type, PromoType::Percent | PromoType::HappyHour)
        && payload.discount_value > 100
    {
        return Err(AppError::BadRequest(
            "Diskon persen maksimal 100%".into(),
        ));
    }
    if let Some(q) = payload.quota_total {
        if q <= 0 {
            return Err(AppError::BadRequest(
                "Kuota promo harus lebih dari 0".into(),
            ));
        }
    }

    let mut store = state.store.write().await;
    if store
        .promos
        .iter()
        .any(|p| p.tenant_id == tenant_id && p.code.eq_ignore_ascii_case(&code))
    {
        return Err(AppError::Conflict(format!("Kode promo '{}' sudah dipakai", code)));
    }

    let promo = Promo {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: payload.branch_id,
        code: code.clone(),
        name: payload.name.trim().to_string(),
        promo_type: payload.promo_type,
        discount_value: payload.discount_value.max(0),
        min_spend: payload.min_spend.max(0),
        quota_total: payload.quota_total,
        quota_used: 0,
        stackable: payload.stackable.unwrap_or(false),
        is_active: true,
    };

    store.promos.push(promo.clone());
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: payload.branch_id,
        actor_name: claims.full_name,
        action: "promo_created".into(),
        entity_type: "promo".into(),
        entity_id: Some(promo.id),
        details: format!("Promo baru '{}' ({}) dibuat", promo.name, promo.code),
        created_at: Utc::now(),
    });
    Ok(Json(promo))
}

/// PATCH /admin/promos/{promo_id}/toggle — Enable/disable promo
pub async fn toggle_promo(
    claims: Claims,
    Path(promo_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<Promo>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let mut store = state.store.write().await;

    let idx = store
        .promos
        .iter()
        .position(|p| p.id == promo_id)
        .ok_or_else(|| AppError::NotFound("Promo tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.promos[idx].tenant_id)?;

    store.promos[idx].is_active = !store.promos[idx].is_active;
    Ok(Json(store.promos[idx].clone()))
}

/// GET /branches/{branch_id}/promos
pub async fn list_branch_promos(
    Path(branch_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<Promo>>> {
    let store = state.store.read().await;
    let branch = store
        .branches
        .iter()
        .find(|b| b.id == branch_id)
        .ok_or_else(|| AppError::NotFound("Cabang tidak ditemukan".into()))?;

    let promos = store
        .promos
        .iter()
        .filter(|p| {
            p.tenant_id == branch.tenant_id
                && p.is_active
                && (p.branch_id.is_none() || p.branch_id == Some(branch_id))
        })
        .cloned()
        .collect();

    Ok(Json(promos))
}

/// Pure server-side promo discount calculator (never trust client-sent discount totals)
pub fn calculate_promo_discount(
    promo: &Promo,
    subtotal: i64,
    cheapest_item_price: i64,
    total_qty: i32,
) -> AppResult<i64> {
    if !promo.is_active {
        return Err(AppError::BadRequest("Promo sudah tidak aktif".into()));
    }
    if let Some(quota) = promo.quota_total {
        if promo.quota_used >= quota {
            return Err(AppError::BadRequest("Kuota promo telah habis".into()));
        }
    }
    if subtotal < promo.min_spend {
        return Err(AppError::BadRequest(format!(
            "Minimal belanja untuk promo {} adalah Rp{}",
            promo.code, promo.min_spend
        )));
    }

    let discount = match promo.promo_type {
        PromoType::Percent | PromoType::HappyHour => {
            (((subtotal as i128) * (promo.discount_value.clamp(0, 100) as i128)) / 100) as i64
        }
        PromoType::Fixed | PromoType::Voucher | PromoType::Bundle => promo.discount_value.max(0),
        PromoType::Bogo => {
            if total_qty >= 2 {
                cheapest_item_price.max(0)
            } else {
                0
            }
        }
    };

    Ok(discount.min(subtotal))
}
