use axum::{
    extract::{FromRequestParts, State},
    http::{header::AUTHORIZATION, request::Parts},
    Json,
};
use chrono::{Duration, Utc};
use hmac::{Hmac, Mac};
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{AuditLog, RoleCode, User};
use crate::state::AppState;

type HmacSha256 = Hmac<Sha256>;

const HASH_ROUNDS: usize = 10_000;
const RATE_LIMIT_MAX_ATTEMPTS: usize = 5;
const RATE_LIMIT_WINDOW_SECS: i64 = 300; // 5 minutes

/// Constant-time byte comparison to prevent timing side-channel attacks
pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Hash a password or PIN with salted iterated HMAC-SHA256 (10,000 rounds)
pub fn hash_secret(plain: &str, salt: &str) -> String {
    let mut state = format!("{}:{}", salt, plain).into_bytes();
    for round in 0..HASH_ROUNDS {
        let mut mac =
            HmacSha256::new_from_slice(salt.as_bytes()).expect("HMAC accepts any key size");
        mac.update(&state);
        mac.update(&(round as u32).to_be_bytes());
        state = mac.finalize().into_bytes().to_vec();
    }
    format!("v1${}${}", salt, hex::encode(state))
}

/// Verify plaintext password or PIN against stored salted hash (constant-time)
pub fn verify_secret(plain: &str, stored: &str) -> bool {
    if let Some(rest) = stored.strip_prefix("v1$") {
        let mut parts = rest.splitn(2, '$');
        let salt = match parts.next() {
            Some(s) if !s.is_empty() => s,
            _ => return false,
        };
        let expected_hex = match parts.next() {
            Some(h) if !h.is_empty() => h,
            _ => return false,
        };
        let computed = hash_secret(plain, salt);
        let computed_hex = computed
            .strip_prefix(&format!("v1${}$", salt))
            .unwrap_or("");
        return constant_time_eq(computed_hex.as_bytes(), expected_hex.as_bytes());
    }
    // Legacy plaintext fallback only if ever encountered
    constant_time_eq(plain.as_bytes(), stored.as_bytes())
}

pub async fn check_rate_limit(state: &AppState, bucket_key: &str) -> AppResult<()> {
    let now = Utc::now();
    let cutoff = now - Duration::seconds(RATE_LIMIT_WINDOW_SECS);
    let mut map = state.login_attempts.write().await;
    let entry = map.entry(bucket_key.to_string()).or_default();
    entry.retain(|ts| *ts > cutoff);
    if entry.len() >= RATE_LIMIT_MAX_ATTEMPTS {
        let oldest = entry[0];
        let wait_secs = (oldest + Duration::seconds(RATE_LIMIT_WINDOW_SECS) - now)
            .num_seconds()
            .max(1);
        return Err(AppError::TooManyRequests(format!(
            "Terlalu banyak percobaan gagal. Akun/PIN dikunci sementara selama {} detik demi keamanan.",
            wait_secs
        )));
    }
    Ok(())
}

pub async fn record_failed_attempt(state: &AppState, bucket_key: &str) {
    let now = Utc::now();
    let cutoff = now - Duration::seconds(RATE_LIMIT_WINDOW_SECS);
    let mut map = state.login_attempts.write().await;
    let entry = map.entry(bucket_key.to_string()).or_default();
    entry.retain(|ts| *ts > cutoff);
    entry.push(now);
}

pub async fn clear_failed_attempts(state: &AppState, bucket_key: &str) {
    let mut map = state.login_attempts.write().await;
    map.remove(bucket_key);
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: Uuid,
    pub tenant_id: Option<Uuid>,
    pub branch_id: Option<Uuid>,
    pub role: RoleCode,
    pub full_name: String,
    pub exp: usize,
}

/// Optional JWT claims extractor (returns None if no Authorization header is sent; rejects invalid tokens)
#[derive(Clone, Debug)]
pub struct OptionalClaims(pub Option<Claims>);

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

#[derive(Debug, Deserialize)]
pub struct ChangeCredentialsRequest {
    pub current_password: String,
    pub new_password: Option<String>,
    pub new_pin: Option<String>,
}

fn decode_jwt_token(token: &str, secret: &str) -> Result<Claims, AppError> {
    let mut validation = Validation::new(Algorithm::HS256);
    validation.validate_exp = true;
    decode::<Claims>(token, &DecodingKey::from_secret(secret.as_bytes()), &validation)
        .map(|data| data.claims)
        .map_err(|_| AppError::Unauthorized("Token sesi tidak valid atau sudah kedaluwarsa".into()))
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
            .ok_or_else(|| {
                AppError::Unauthorized("Akses ditolak: login staf diperlukan".into())
            })?;

        let token = auth_header
            .strip_prefix("Bearer ")
            .ok_or_else(|| AppError::Unauthorized("Format Bearer token tidak valid".into()))?;

        decode_jwt_token(token, &state.config.jwt_secret)
    }
}

impl FromRequestParts<AppState> for OptionalClaims {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let Some(auth_header) = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
        else {
            return Ok(OptionalClaims(None));
        };

        let Some(token) = auth_header.strip_prefix("Bearer ") else {
            return Ok(OptionalClaims(None));
        };

        match decode_jwt_token(token, &state.config.jwt_secret) {
            Ok(claims) => Ok(OptionalClaims(Some(claims))),
            Err(_) => Ok(OptionalClaims(None)),
        }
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
    let bucket_key = if payload.cashier_pin.is_some() {
        format!(
            "pin:{}",
            payload
                .branch_id
                .map(|b| b.to_string())
                .unwrap_or_else(|| "global".into())
        )
    } else {
        format!(
            "email:{}",
            payload
                .email
                .as_deref()
                .unwrap_or("")
                .trim()
                .to_lowercase()
        )
    };

    check_rate_limit(&state, &bucket_key).await?;

    let found_user = {
        let store = state.store.read().await;
        if let Some(pin) = payload.cashier_pin.as_deref().map(str::trim) {
            store
                .users
                .iter()
                .find(|u| {
                    u.cashier_pin
                        .as_deref()
                        .map(|stored| verify_secret(pin, stored))
                        .unwrap_or(false)
                        && (payload.branch_id.is_none()
                            || u.branch_id == payload.branch_id
                            || u.branch_id.is_none())
                })
                .cloned()
        } else {
            let email = payload
                .email
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| AppError::BadRequest("Email atau PIN staf wajib diisi".into()))?;
            let password = payload
                .password
                .as_deref()
                .filter(|s| !s.is_empty())
                .ok_or_else(|| AppError::BadRequest("Kata sandi wajib diisi".into()))?;

            store
                .users
                .iter()
                .find(|u| u.email.eq_ignore_ascii_case(email) && verify_secret(password, &u.password))
                .cloned()
        }
    };

    let Some(user) = found_user else {
        record_failed_attempt(&state, &bucket_key).await;
        return Err(AppError::Unauthorized(if payload.cashier_pin.is_some() {
            "PIN staf tidak valid".into()
        } else {
            "Email atau kata sandi salah".into()
        }));
    };

    clear_failed_attempts(&state, &bucket_key).await;

    let exp = (Utc::now() + Duration::hours(8)).timestamp() as usize;
    let claims = Claims {
        sub: user.id,
        tenant_id: user.tenant_id,
        branch_id: user.branch_id,
        role: user.role.clone(),
        full_name: user.full_name.clone(),
        exp,
    };

    let token = encode(
        &Header::new(Algorithm::HS256),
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

/// POST /auth/change-credentials — Authenticated staff updates their password and/or 4-6 digit PIN
pub async fn change_credentials(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<ChangeCredentialsRequest>,
) -> AppResult<Json<serde_json::Value>> {
    if payload.new_password.is_none() && payload.new_pin.is_none() {
        return Err(AppError::BadRequest(
            "Isi kata sandi baru atau PIN baru yang ingin diubah".into(),
        ));
    }

    if let Some(ref np) = payload.new_password {
        if np.len() < 8 {
            return Err(AppError::BadRequest(
                "Kata sandi baru minimal 8 karakter demi keamanan".into(),
            ));
        }
    }

    if let Some(ref pin) = payload.new_pin {
        let p = pin.trim();
        if p.len() < 4 || p.len() > 6 || !p.chars().all(|c| c.is_ascii_digit()) {
            return Err(AppError::BadRequest(
                "PIN baru harus berupa 4 hingga 6 digit angka".into(),
            ));
        }
    }

    let mut store = state.store.write().await;
    let idx = store
        .users
        .iter()
        .position(|u| u.id == claims.sub)
        .ok_or_else(|| AppError::NotFound("Akun tidak ditemukan".into()))?;

    if !verify_secret(&payload.current_password, &store.users[idx].password) {
        return Err(AppError::Unauthorized(
            "Kata sandi saat ini tidak cocok".into(),
        ));
    }

    if let Some(ref new_pin) = payload.new_pin {
        let p = new_pin.trim();
        let dup = store.users.iter().enumerate().any(|(i, u)| {
            i != idx
                && u.cashier_pin
                    .as_deref()
                    .map(|stored| verify_secret(p, stored))
                    .unwrap_or(false)
        });
        if dup {
            return Err(AppError::Conflict(
                "PIN tersebut sudah digunakan oleh staf lain. Pilih kombinasi angka berbeda.".into(),
            ));
        }
        let salt = format!("pin-{}", Uuid::new_v4());
        store.users[idx].cashier_pin = Some(hash_secret(p, &salt));
    }

    if let Some(ref new_pwd) = payload.new_password {
        let salt = format!("pwd-{}", Uuid::new_v4());
        store.users[idx].password = hash_secret(new_pwd, &salt);
    }

    if let Some(tid) = claims.tenant_id {
        store.audit_logs.push(AuditLog {
            id: Uuid::new_v4(),
            tenant_id: tid,
            branch_id: claims.branch_id,
            actor_name: claims.full_name,
            action: "credentials_updated".into(),
            entity_type: "user".into(),
            entity_id: Some(claims.sub),
            details: "Kata sandi / PIN keamanan akun berhasil diperbarui".into(),
            created_at: Utc::now(),
        });
    }

    Ok(Json(serde_json::json!({
        "ok": true,
        "message": "Kredensial keamanan akun berhasil diperbarui!"
    })))
}
