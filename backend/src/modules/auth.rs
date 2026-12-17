use axum::{
    extract::{FromRequestParts, State},
    http::{header::AUTHORIZATION, request::Parts},
    Json,
};
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{RoleCode, User};
use crate::state::AppState;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: Uuid,
    pub tenant_id: Option<Uuid>,
    pub branch_id: Option<Uuid>,
    pub role: RoleCode,
    pub full_name: String,
    pub exp: usize,
}

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub email: Option<String>,
    pub password: Option<String>,
    pub cashier_pin: Option<String>,
    pub branch_id: Option<Uuid>,
}

#[derive(Debug, Serialize)]
pub struct LoginResponse {
    pub access_token: String,
    pub token_type: String,
    pub user: User,
}

impl FromRequestParts<AppState> for Claims {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let auth_header = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| AppError::Unauthorized("Missing Authorization header".into()))?;

        let token = auth_header
            .strip_prefix("Bearer ")
            .ok_or_else(|| AppError::Unauthorized("Invalid Bearer token format".into()))?;

        let token_data = decode::<Claims>(
            token,
            &DecodingKey::from_secret(state.config.jwt_secret.as_bytes()),
            &Validation::default(),
        )
        .map_err(|_| AppError::Unauthorized("Invalid or expired token".into()))?;

        Ok(token_data.claims)
    }
}

pub fn ensure_roles(claims: &Claims, allowed: &[RoleCode]) -> AppResult<()> {
    if claims.role == RoleCode::SuperAdmin || allowed.contains(&claims.role) {
        return Ok(());
    }
    Err(AppError::Forbidden(format!(
        "Peran {:?} tidak diizinkan untuk aksi ini",
        claims.role
    )))
}

pub fn ensure_tenant_access(claims: &Claims, target_tenant_id: Uuid) -> AppResult<()> {
    if claims.role == RoleCode::SuperAdmin {
        return Ok(());
    }
    match claims.tenant_id {
        Some(tid) if tid == target_tenant_id => Ok(()),
        _ => Err(AppError::Forbidden(
            "Akses lintas tenant ditolak (isolasi multi-tenant aktif)".into(),
        )),
    }
}

pub async fn login(
    State(state): State<AppState>,
    Json(payload): Json<LoginRequest>,
) -> AppResult<Json<LoginResponse>> {
    let store = state.store.read().await;

    let user = if let Some(pin) = payload.cashier_pin.as_deref() {
        store
            .users
            .iter()
            .find(|u| {
                u.cashier_pin.as_deref() == Some(pin)
                    && (payload.branch_id.is_none() || u.branch_id == payload.branch_id || u.branch_id.is_none())
            })
            .cloned()
            .ok_or_else(|| AppError::Unauthorized("PIN kasir tidak valid".into()))?
    } else {
        let email = payload
            .email
            .as_deref()
            .ok_or_else(|| AppError::BadRequest("Email atau cashier_pin wajib diisi".into()))?;
        let password = payload
            .password
            .as_deref()
            .ok_or_else(|| AppError::BadRequest("Password wajib diisi".into()))?;

        store
            .users
            .iter()
            .find(|u| u.email.eq_ignore_ascii_case(email) && u.password == password)
            .cloned()
            .ok_or_else(|| AppError::Unauthorized("Email atau kata sandi salah".into()))?
    };

    let exp = (Utc::now() + Duration::hours(12)).timestamp() as usize;
    let claims = Claims {
        sub: user.id,
        tenant_id: user.tenant_id,
        branch_id: user.branch_id,
        role: user.role.clone(),
        full_name: user.full_name.clone(),
        exp,
    };

    let token = encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(state.config.jwt_secret.as_bytes()),
    )
    .map_err(|e| AppError::Internal(e.to_string()))?;

    Ok(Json(LoginResponse {
        access_token: token,
        token_type: "Bearer".to_string(),
        user,
    }))
}
