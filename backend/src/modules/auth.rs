use axum::{
    extract::{FromRequestParts, Path, State},
    http::{header::AUTHORIZATION, request::Parts, HeaderMap},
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
        // Security: Use a canonical bucket (never trust arbitrary random branch_id UUIDs to bypass rate limits!)
        let validated_branch = if let Some(bid) = payload.branch_id {
            let store = state.store.read().await;
            if store.branches.iter().any(|b| b.id == bid) {
                bid.to_string()
            } else {
                "global".to_string()
            }
        } else {
            "global".to_string()
        };
        format!("pin:{}", validated_branch)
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

    if !user.is_active {
        return Err(AppError::Forbidden(
            "Akun staf ini telah dinonaktifkan oleh Owner/Manajer Cabang.".into(),
        ));
    }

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

// =============================================================================
// ADMIN USER & STAFF MANAGEMENT (/admin/users)
// =============================================================================

#[derive(Debug, Serialize)]
pub struct AdminUserView {
    pub id: Uuid,
    pub tenant_id: Option<Uuid>,
    pub branch_id: Option<Uuid>,
    pub branch_name: Option<String>,
    pub role: RoleCode,
    pub full_name: String,
    pub email: String,
    pub has_pin: bool,
    pub is_active: bool,
    pub totp_enabled: bool,
}

#[derive(Debug, Deserialize)]
pub struct CreateAdminUserRequest {
    pub full_name: String,
    pub email: String,
    pub role: RoleCode,
    pub branch_id: Option<Uuid>,
    pub password: String,
    pub cashier_pin: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateAdminUserRequest {
    pub full_name: Option<String>,
    pub role: Option<RoleCode>,
    pub branch_id: Option<Uuid>,
    pub is_active: Option<bool>,
    pub reset_password: Option<String>,
    pub reset_pin: Option<String>,
    pub clear_pin: Option<bool>,
}

fn validate_pin_format(pin: &str) -> AppResult<()> {
    if pin.len() < 4 || pin.len() > 6 || !pin.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::BadRequest(
            "PIN harus berupa 4 hingga 6 digit angka".into(),
        ));
    }
    Ok(())
}

/// GET /admin/users — List all staff accounts in this cafe tenant
pub async fn list_admin_users(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<AdminUserView>>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let store = state.store.read().await;
    let list: Vec<AdminUserView> = store
        .users
        .iter()
        .filter(|u| u.tenant_id == Some(tenant_id))
        .map(|u| {
            let branch_name = u.branch_id.and_then(|bid| {
                store
                    .branches
                    .iter()
                    .find(|b| b.id == bid)
                    .map(|b| b.name.clone())
            });
            AdminUserView {
                id: u.id,
                tenant_id: u.tenant_id,
                branch_id: u.branch_id,
                branch_name,
                role: u.role.clone(),
                full_name: u.full_name.clone(),
                email: u.email.clone(),
                has_pin: u.cashier_pin.is_some(),
                is_active: u.is_active,
                totp_enabled: u.totp_enabled,
            }
        })
        .collect();

    Ok(Json(list))
}

/// POST /admin/users — Create a new staff account (Owner can create any role; Manager creates Cashier/Kitchen/Waiter)
pub async fn create_admin_user(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<CreateAdminUserRequest>,
) -> AppResult<Json<AdminUserView>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    if matches!(payload.role, RoleCode::SuperAdmin | RoleCode::Customer) {
        return Err(AppError::BadRequest(
            "Peran staf tidak valid untuk akun internal kafe".into(),
        ));
    }
    if claims.role == RoleCode::BranchManager
        && matches!(payload.role, RoleCode::Owner | RoleCode::BranchManager)
    {
        return Err(AppError::Forbidden(
            "Hanya Owner yang dapat menambahkan akun Owner atau Manajer Cabang".into(),
        ));
    }

    let full_name = payload.full_name.trim().to_string();
    let email = payload.email.trim().to_lowercase();
    if full_name.is_empty() || !email.contains('@') {
        return Err(AppError::BadRequest(
            "Nama lengkap dan alamat email valid wajib diisi".into(),
        ));
    }
    if payload.password.len() < 8 {
        return Err(AppError::BadRequest(
            "Kata sandi minimal 8 karakter demi keamanan".into(),
        ));
    }

    let clean_pin = payload
        .cashier_pin
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    if let Some(ref p) = clean_pin {
        validate_pin_format(p)?;
    }

    let mut store = state.store.write().await;
    if store
        .users
        .iter()
        .any(|u| u.email.eq_ignore_ascii_case(&email))
    {
        return Err(AppError::Conflict(format!(
            "Email '{}' sudah terdaftar di sistem",
            email
        )));
    }
    if let Some(ref p) = clean_pin {
        let dup_pin = store.users.iter().any(|u| {
            u.tenant_id == Some(tenant_id)
                && u.cashier_pin
                    .as_deref()
                    .map(|stored| verify_secret(p, stored))
                    .unwrap_or(false)
        });
        if dup_pin {
            return Err(AppError::Conflict(
                "PIN tersebut sudah dipakai staf lain. Gunakan angka berbeda.".into(),
            ));
        }
    }

    let resolved_branch = if payload.role == RoleCode::Owner {
        payload.branch_id
    } else if claims.role == RoleCode::BranchManager {
        claims.branch_id.or(payload.branch_id)
    } else {
        payload.branch_id.or_else(|| {
            store
                .branches
                .iter()
                .find(|b| b.tenant_id == tenant_id)
                .map(|b| b.id)
        })
    };

    let pwd_salt = format!("pwd-{}", Uuid::new_v4());
    let hashed_pin = clean_pin.map(|p| {
        let pin_salt = format!("pin-{}", Uuid::new_v4());
        hash_secret(&p, &pin_salt)
    });

    let new_user = User {
        id: Uuid::new_v4(),
        tenant_id: Some(tenant_id),
        branch_id: resolved_branch,
        role: payload.role,
        full_name,
        email,
        password: hash_secret(&payload.password, &pwd_salt),
        cashier_pin: hashed_pin,
        totp_enabled: false,
        is_active: true,
    };

    let branch_name = new_user.branch_id.and_then(|bid| {
        store
            .branches
            .iter()
            .find(|b| b.id == bid)
            .map(|b| b.name.clone())
    });

    store.users.push(new_user.clone());
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: new_user.branch_id,
        actor_name: claims.full_name,
        action: "user_created".into(),
        entity_type: "user".into(),
        entity_id: Some(new_user.id),
        details: format!(
            "User baru dibuat: {} ({}) • Peran {:?}",
            new_user.full_name, new_user.email, new_user.role
        ),
        created_at: Utc::now(),
    });

    Ok(Json(AdminUserView {
        id: new_user.id,
        tenant_id: new_user.tenant_id,
        branch_id: new_user.branch_id,
        branch_name,
        role: new_user.role,
        full_name: new_user.full_name,
        email: new_user.email,
        has_pin: new_user.cashier_pin.is_some(),
        is_active: new_user.is_active,
        totp_enabled: new_user.totp_enabled,
    }))
}

/// PATCH /admin/users/{user_id} — Edit staff profile, role, active status, or reset password/PIN
pub async fn update_admin_user(
    claims: Claims,
    Path(user_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpdateAdminUserRequest>,
) -> AppResult<Json<AdminUserView>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let mut store = state.store.write().await;
    let idx = store
        .users
        .iter()
        .position(|u| u.id == user_id && u.tenant_id == Some(tenant_id))
        .ok_or_else(|| AppError::NotFound("User staf tidak ditemukan".into()))?;

    if claims.role == RoleCode::BranchManager
        && matches!(
            store.users[idx].role,
            RoleCode::Owner | RoleCode::BranchManager
        )
    {
        return Err(AppError::Forbidden(
            "Manajer Cabang tidak dapat mengubah akun Owner atau Manajer lain".into(),
        ));
    }

    // Protect the last active Owner from being deactivated or demoted
    let active_owners = store
        .users
        .iter()
        .filter(|u| u.tenant_id == Some(tenant_id) && u.role == RoleCode::Owner && u.is_active)
        .count();
    let is_target_active_owner =
        store.users[idx].role == RoleCode::Owner && store.users[idx].is_active;

    if is_target_active_owner && active_owners <= 1 {
        if payload.is_active == Some(false) {
            return Err(AppError::BadRequest(
                "Tidak dapat menonaktifkan satu-satunya akun Owner aktif!".into(),
            ));
        }
        if let Some(ref nr) = payload.role {
            if *nr != RoleCode::Owner {
                return Err(AppError::BadRequest(
                    "Tidak dapat menurunkan peran satu-satunya Owner aktif!".into(),
                ));
            }
        }
    }

    if let Some(ref pwd) = payload.reset_password {
        if !pwd.trim().is_empty() {
            if pwd.len() < 8 {
                return Err(AppError::BadRequest(
                    "Kata sandi baru minimal 8 karakter".into(),
                ));
            }
            let salt = format!("pwd-{}", Uuid::new_v4());
            store.users[idx].password = hash_secret(pwd, &salt);
        }
    }

    if payload.clear_pin == Some(true) {
        store.users[idx].cashier_pin = None;
    } else if let Some(ref pin) = payload.reset_pin {
        let p = pin.trim();
        if !p.is_empty() {
            validate_pin_format(p)?;
            let dup = store.users.iter().enumerate().any(|(i, u)| {
                i != idx
                    && u.tenant_id == Some(tenant_id)
                    && u.cashier_pin
                        .as_deref()
                        .map(|stored| verify_secret(p, stored))
                        .unwrap_or(false)
            });
            if dup {
                return Err(AppError::Conflict(
                    "PIN sudah dipakai staf lain. Pilih kombinasi angka berbeda.".into(),
                ));
            }
            let salt = format!("pin-{}", Uuid::new_v4());
            store.users[idx].cashier_pin = Some(hash_secret(p, &salt));
        }
    }

    if let Some(name) = payload.full_name {
        let trimmed = name.trim();
        if !trimmed.is_empty() {
            store.users[idx].full_name = trimmed.to_string();
        }
    }
    if let Some(role) = payload.role {
        if matches!(role, RoleCode::SuperAdmin | RoleCode::Customer) {
            return Err(AppError::BadRequest("Peran tidak valid".into()));
        }
        if claims.role == RoleCode::BranchManager
            && matches!(role, RoleCode::Owner | RoleCode::BranchManager)
        {
            return Err(AppError::Forbidden(
                "Hanya Owner yang dapat memberikan peran Owner/Manajer".into(),
            ));
        }
        store.users[idx].role = role;
    }
    if payload.branch_id.is_some() {
        store.users[idx].branch_id = payload.branch_id;
    }
    if let Some(active) = payload.is_active {
        store.users[idx].is_active = active;
    }

    let u = store.users[idx].clone();
    let branch_name = u.branch_id.and_then(|bid| {
        store
            .branches
            .iter()
            .find(|b| b.id == bid)
            .map(|b| b.name.clone())
    });

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: u.branch_id,
        actor_name: claims.full_name,
        action: "user_updated".into(),
        entity_type: "user".into(),
        entity_id: Some(u.id),
        details: format!(
            "User {} diperbarui (Peran {:?} • Status: {})",
            u.full_name,
            u.role,
            if u.is_active { "Aktif" } else { "Nonaktif" }
        ),
        created_at: Utc::now(),
    });

    Ok(Json(AdminUserView {
        id: u.id,
        tenant_id: u.tenant_id,
        branch_id: u.branch_id,
        branch_name,
        role: u.role,
        full_name: u.full_name,
        email: u.email,
        has_pin: u.cashier_pin.is_some(),
        is_active: u.is_active,
        totp_enabled: u.totp_enabled,
    }))
}

/// DELETE /admin/users/{user_id} — Remove staff account (Owner only)
pub async fn delete_admin_user(
    claims: Claims,
    Path(user_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<serde_json::Value>> {
    ensure_roles(&claims, &[RoleCode::Owner])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    if user_id == claims.sub {
        return Err(AppError::BadRequest(
            "Anda tidak dapat menghapus akun yang sedang login".into(),
        ));
    }

    let mut store = state.store.write().await;
    let idx = store
        .users
        .iter()
        .position(|u| u.id == user_id && u.tenant_id == Some(tenant_id))
        .ok_or_else(|| AppError::NotFound("User tidak ditemukan".into()))?;

    let active_owners = store
        .users
        .iter()
        .filter(|u| u.tenant_id == Some(tenant_id) && u.role == RoleCode::Owner && u.is_active)
        .count();
    if store.users[idx].role == RoleCode::Owner && active_owners <= 1 {
        return Err(AppError::BadRequest(
            "Tidak dapat menghapus satu-satunya akun Owner".into(),
        ));
    }

    let removed = store.users.remove(idx);
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: removed.branch_id,
        actor_name: claims.full_name,
        action: "user_deleted".into(),
        entity_type: "user".into(),
        entity_id: Some(removed.id),
        details: format!("User dihapus: {} ({})", removed.full_name, removed.email),
        created_at: Utc::now(),
    });

    Ok(Json(serde_json::json!({
        "ok": true,
        "deleted_id": removed.id
    })))
}

// =============================================================================
// FIRST-TIME NEW COFFEE SHOP SETUP WIZARD (/setup/status, /setup/bootstrap-owner)
// =============================================================================

#[derive(Debug, Serialize)]
pub struct SetupStatusResponse {
    pub needs_setup: bool,
    pub has_owner: bool,
    pub cafe_name: String,
}

#[derive(Debug, Deserialize)]
pub struct BootstrapOwnerRequest {
    pub setup_token: String,
    pub cafe_name: String,
    pub branch_name: String,
    pub city: String,
    pub owner_name: String,
    pub owner_email: String,
    pub owner_password: String,
    pub owner_pin: String,
}

/// GET /setup/status — Check if this installation is a fresh coffee shop waiting for its first Owner Admin
pub async fn get_setup_status(
    State(state): State<AppState>,
) -> AppResult<Json<SetupStatusResponse>> {
    let store = state.store.read().await;
    let has_owner = store
        .users
        .iter()
        .any(|u| u.role == RoleCode::Owner && u.is_active);
    let cafe_name = store
        .tenants
        .first()
        .map(|t| t.name.clone())
        .unwrap_or_else(|| "Kafe Baru".into());

    Ok(Json(SetupStatusResponse {
        needs_setup: !store.setup_completed || !has_owner,
        has_owner,
        cafe_name,
    }))
}

/// POST /setup/bootstrap-owner — One-time secure wizard to create the first Owner Admin on a fresh install.
/// Permanently locks itself once completed!
pub async fn bootstrap_first_owner(
    State(state): State<AppState>,
    Json(payload): Json<BootstrapOwnerRequest>,
) -> AppResult<Json<LoginResponse>> {
    check_rate_limit(&state, "setup:bootstrap").await?;

    let mut store = state.store.write().await;
    let has_owner = store
        .users
        .iter()
        .any(|u| u.role == RoleCode::Owner && u.is_active);
    if store.setup_completed && has_owner {
        return Err(AppError::Forbidden(
            "Setup awal sudah selesai dan terkunci permanen. Silakan login atau kelola user lewat /dashboard/users.".into(),
        ));
    }

    if !constant_time_eq(
        payload.setup_token.trim().as_bytes(),
        state.config.setup_token.as_bytes(),
    ) {
        drop(store);
        record_failed_attempt(&state, "setup:bootstrap").await;
        return Err(AppError::Unauthorized(
            "One-Time Setup Token tidak cocok! Cek token pada terminal server lokal atau file .env (INITIAL_SETUP_TOKEN).".into(),
        ));
    }

    if payload.cafe_name.trim().is_empty()
        || payload.owner_name.trim().is_empty()
        || !payload.owner_email.contains('@')
    {
        return Err(AppError::BadRequest(
            "Nama kafe, nama Owner, dan email valid wajib diisi".into(),
        ));
    }
    if payload.owner_password.len() < 8 {
        return Err(AppError::BadRequest(
            "Kata sandi Owner minimal 8 karakter".into(),
        ));
    }
    validate_pin_format(payload.owner_pin.trim())?;

    // Update primary tenant & branch branding for the new coffee shop
    let tenant_id = if let Some(t) = store.tenants.first_mut() {
        t.name = payload.cafe_name.trim().to_string();
        t.id
    } else {
        let tid = Uuid::new_v4();
        store.tenants.push(crate::models::Tenant {
            id: tid,
            slug: "pendopo-coffee".into(),
            name: payload.cafe_name.trim().to_string(),
            tagline: "Specialty Coffee & Space".into(),
            logo_url: "".into(),
            primary_color: "#5D9668".into(),
            accent_color: "#EE6C4D".into(),
            subdomain: "kafe".into(),
            merchant_tier: crate::models::MerchantTier::Micro,
            plan_code: "Bisnis".into(),
            multi_branch_enabled: false,
            primary_branch_id: None,
            theme_id: "vibrant_matcha".into(),
            display_slide_seconds: 6,
            display_items_per_page: 6,
            display_mode: "menu_only".into(),
            display_video_muted: true,
            display_videos: vec![],
            enabled_modules: crate::models::EnabledModules::default(),
            is_active: true,
        });
        tid
    };

    if let Some(b) = store.branches.iter_mut().find(|b| b.tenant_id == tenant_id) {
        if !payload.branch_name.trim().is_empty() {
            b.name = payload.branch_name.trim().to_string();
        }
        if !payload.city.trim().is_empty() {
            b.city = payload.city.trim().to_string();
        }
    }
    if let Some(lc) = store
        .landing_configs
        .iter_mut()
        .find(|l| l.tenant_id == tenant_id)
    {
        lc.brand_name = payload.cafe_name.trim().to_string();
    }
    if let Some(rc) = store
        .receipt_configs
        .iter_mut()
        .find(|r| r.tenant_id == tenant_id)
    {
        rc.store_name = payload.cafe_name.trim().to_uppercase();
        if !payload.branch_name.trim().is_empty() {
            rc.branch_subtitle = payload.branch_name.trim().to_string();
        }
    }

    let pwd_salt = format!("pwd-{}", Uuid::new_v4());
    let pin_salt = format!("pin-{}", Uuid::new_v4());
    let owner = User {
        id: Uuid::new_v4(),
        tenant_id: Some(tenant_id),
        branch_id: None,
        role: RoleCode::Owner,
        full_name: payload.owner_name.trim().to_string(),
        email: payload.owner_email.trim().to_lowercase(),
        password: hash_secret(&payload.owner_password, &pwd_salt),
        cashier_pin: Some(hash_secret(payload.owner_pin.trim(), &pin_salt)),
        totp_enabled: false,
        is_active: true,
    };

    store.users.push(owner.clone());
    store.setup_completed = true;
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: None,
        actor_name: owner.full_name.clone(),
        action: "initial_owner_bootstrapped".into(),
        entity_type: "tenant".into(),
        entity_id: Some(owner.id),
        details: format!(
            "Setup kafe baru selesai: '{}' • Owner pertama: {}",
            payload.cafe_name.trim(),
            owner.email
        ),
        created_at: Utc::now(),
    });
    drop(store);

    clear_failed_attempts(&state, "setup:bootstrap").await;

    let exp = (Utc::now() + Duration::hours(8)).timestamp() as usize;
    let claims = Claims {
        sub: owner.id,
        tenant_id: owner.tenant_id,
        branch_id: owner.branch_id,
        role: owner.role.clone(),
        full_name: owner.full_name.clone(),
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
        user: owner,
    }))
}

// =============================================================================
// AUTHORIZED CAFE DEVICE PAIRING & LOCK (POS & KDS — works on Cloud + Dynamic IP!)
// =============================================================================

#[derive(Debug, Serialize)]
pub struct AdminDeviceView {
    pub id: Uuid,
    pub branch_id: Option<Uuid>,
    pub branch_name: Option<String>,
    pub name: String,
    pub scope: String,
    pub device_fingerprint: String,
    pub is_active: bool,
    pub created_by: String,
    pub created_at: chrono::DateTime<Utc>,
    pub last_seen_at: chrono::DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct AdminDevicesOverviewResponse {
    pub device_lock_enabled: bool,
    pub local_only_pos_kds: bool,
    pub devices: Vec<AdminDeviceView>,
    pub active_pairing_codes: Vec<crate::models::DevicePairingCode>,
}

#[derive(Debug, Deserialize)]
pub struct CreatePairingCodeRequest {
    pub device_name: String,
    pub scope: Option<String>, // "pos" | "kds" | "both"
    pub branch_id: Option<Uuid>,
}

#[derive(Debug, Deserialize)]
pub struct PairDeviceRequest {
    pub pairing_code: String,
    pub device_fingerprint: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct PairDeviceResponse {
    pub ok: bool,
    pub device_id: Uuid,
    pub device_name: String,
    pub scope: String,
    pub device_token: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateDeviceLockPolicyRequest {
    pub device_lock_enabled: bool,
}

#[derive(Debug, Serialize)]
pub struct VerifyDeviceResponse {
    pub device_lock_enabled: bool,
    pub authorized: bool,
    pub device_name: Option<String>,
    pub scope: Option<String>,
}

/// GET /admin/devices — List paired POS/KDS devices & active 1-time pairing codes
pub async fn list_admin_devices(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<AdminDevicesOverviewResponse>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let now = Utc::now();
    let store = state.store.read().await;
    let devices: Vec<AdminDeviceView> = store
        .authorized_devices
        .iter()
        .filter(|d| d.tenant_id == tenant_id)
        .map(|d| {
            let branch_name = d.branch_id.and_then(|bid| {
                store
                    .branches
                    .iter()
                    .find(|b| b.id == bid)
                    .map(|b| b.name.clone())
            });
            AdminDeviceView {
                id: d.id,
                branch_id: d.branch_id,
                branch_name,
                name: d.name.clone(),
                scope: d.scope.clone(),
                device_fingerprint: d.device_fingerprint.clone(),
                is_active: d.is_active,
                created_by: d.created_by.clone(),
                created_at: d.created_at,
                last_seen_at: d.last_seen_at,
            }
        })
        .collect();

    let active_pairing_codes: Vec<crate::models::DevicePairingCode> = store
        .device_pairing_codes
        .iter()
        .filter(|c| c.tenant_id == tenant_id && !c.used && c.expires_at > now)
        .cloned()
        .collect();

    Ok(Json(AdminDevicesOverviewResponse {
        device_lock_enabled: store.network_security.device_lock_enabled,
        local_only_pos_kds: store.network_security.local_only_pos_kds,
        devices,
        active_pairing_codes,
    }))
}

/// POST /admin/devices/pairing-code — Generate a 1-time 15-minute pairing code for a POS tablet/PC or KDS screen
pub async fn create_device_pairing_code(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<CreatePairingCodeRequest>,
) -> AppResult<Json<crate::models::DevicePairingCode>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let device_name = payload.device_name.trim().to_string();
    if device_name.is_empty() {
        return Err(AppError::BadRequest(
            "Nama perangkat wajib diisi (mis. Tablet Kasir Utama / Layar Dapur 1)".into(),
        ));
    }

    let scope = match payload
        .scope
        .as_deref()
        .unwrap_or("both")
        .trim()
        .to_lowercase()
        .as_str()
    {
        "pos" => "pos".to_string(),
        "kds" => "kds".to_string(),
        _ => "both".to_string(),
    };

    let raw = Uuid::new_v4().to_string().replace('-', "").to_uppercase();
    let code = format!("PAIR-{}-{}", &raw[0..4], &raw[4..8]);
    let now = Utc::now();

    let pairing = crate::models::DevicePairingCode {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: payload.branch_id.or(claims.branch_id),
        code,
        device_name: device_name.clone(),
        scope: scope.clone(),
        created_by: claims.full_name.clone(),
        expires_at: now + Duration::minutes(15),
        used: false,
    };

    let mut store = state.store.write().await;
    store.device_pairing_codes.push(pairing.clone());
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: pairing.branch_id,
        actor_name: claims.full_name,
        action: "device_pairing_code_created".into(),
        entity_type: "device".into(),
        entity_id: Some(pairing.id),
        details: format!(
            "Kode pairing 1× pakai dibuat untuk '{}' (Akses: {})",
            device_name,
            scope.to_uppercase()
        ),
        created_at: now,
    });

    Ok(Json(pairing))
}

/// POST /devices/pair — Redeem a 1-time pairing code on a cafe tablet/HP/PC to obtain a permanent Device Token
pub async fn pair_cafe_device(
    State(state): State<AppState>,
    Json(payload): Json<PairDeviceRequest>,
) -> AppResult<Json<PairDeviceResponse>> {
    check_rate_limit(&state, "device:pair").await?;
    let input_code = payload.pairing_code.trim().to_uppercase();
    if input_code.is_empty() {
        return Err(AppError::BadRequest("Kode pairing wajib diisi".into()));
    }

    let now = Utc::now();
    let mut store = state.store.write().await;

    let code_idx = store
        .device_pairing_codes
        .iter()
        .position(|c| !c.used && c.expires_at > now && c.code.eq_ignore_ascii_case(&input_code));

    let Some(idx) = code_idx else {
        drop(store);
        record_failed_attempt(&state, "device:pair").await;
        return Err(AppError::Unauthorized(
            "Kode pairing tidak valid, sudah terpakai, atau telah kedaluwarsa (15 menit). Minta kode baru ke Owner.".into(),
        ));
    };

    store.device_pairing_codes[idx].used = true;
    let code_entry = store.device_pairing_codes[idx].clone();

    let raw_token = format!(
        "dev_{}{}",
        Uuid::new_v4().to_string().replace('-', ""),
        Uuid::new_v4().to_string().replace('-', "")
    );
    let token_salt = format!("dev-{}", Uuid::new_v4());
    let token_hash = hash_secret(&raw_token, &token_salt);

    let fp = payload
        .device_fingerprint
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.chars().take(120).collect::<String>())
        .unwrap_or_else(|| "Perangkat Kasir / Dapur".into());

    let device = crate::models::AuthorizedDevice {
        id: Uuid::new_v4(),
        tenant_id: code_entry.tenant_id,
        branch_id: code_entry.branch_id,
        name: code_entry.device_name.clone(),
        scope: code_entry.scope.clone(),
        token_hash,
        device_fingerprint: fp,
        is_active: true,
        created_by: code_entry.created_by.clone(),
        created_at: now,
        last_seen_at: now,
    };

    store.authorized_devices.push(device.clone());
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id: device.tenant_id,
        branch_id: device.branch_id,
        actor_name: device.created_by.clone(),
        action: "device_paired".into(),
        entity_type: "device".into(),
        entity_id: Some(device.id),
        details: format!(
            "Perangkat '{}' ({}) berhasil dipasangkan & diotorisasi",
            device.name,
            device.scope.to_uppercase()
        ),
        created_at: now,
    });
    drop(store);

    clear_failed_attempts(&state, "device:pair").await;

    Ok(Json(PairDeviceResponse {
        ok: true,
        device_id: device.id,
        device_name: device.name,
        scope: device.scope,
        device_token: raw_token,
    }))
}

/// GET /devices/verify — Check if the current browser/tablet has a valid Authorized Cafe Device token
pub async fn verify_cafe_device(
    headers: HeaderMap,
    State(state): State<AppState>,
) -> AppResult<Json<VerifyDeviceResponse>> {
    let provided = headers
        .get("x-device-token")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .unwrap_or("");

    let mut store = state.store.write().await;
    let lock_enabled = store.network_security.device_lock_enabled;

    if !provided.is_empty() {
        if let Some(dev) = store
            .authorized_devices
            .iter_mut()
            .find(|d| d.is_active && verify_secret(provided, &d.token_hash))
        {
            dev.last_seen_at = Utc::now();
            return Ok(Json(VerifyDeviceResponse {
                device_lock_enabled: lock_enabled,
                authorized: true,
                device_name: Some(dev.name.clone()),
                scope: Some(dev.scope.clone()),
            }));
        }
    }

    Ok(Json(VerifyDeviceResponse {
        device_lock_enabled: lock_enabled,
        authorized: !lock_enabled,
        device_name: None,
        scope: None,
    }))
}

/// PATCH /admin/devices/policy — Enable or disable strict Authorized Device Lock for POS & KDS
pub async fn update_device_lock_policy(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<UpdateDeviceLockPolicyRequest>,
) -> AppResult<Json<serde_json::Value>> {
    ensure_roles(&claims, &[RoleCode::Owner])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let mut store = state.store.write().await;
    store.network_security.device_lock_enabled = payload.device_lock_enabled;
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "device_lock_policy_updated".into(),
        entity_type: "security".into(),
        entity_id: None,
        details: format!(
            "Kunci Perangkat Terdaftar (POS/KDS) diubah menjadi: {}",
            if payload.device_lock_enabled {
                "AKTIF"
            } else {
                "NONAKTIF"
            }
        ),
        created_at: Utc::now(),
    });

    Ok(Json(serde_json::json!({
        "ok": true,
        "device_lock_enabled": payload.device_lock_enabled
    })))
}

/// DELETE /admin/devices/{device_id} — Immediately revoke a lost, stolen, or retired tablet/PC
pub async fn revoke_admin_device(
    claims: Claims,
    Path(device_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<serde_json::Value>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let mut store = state.store.write().await;
    let idx = store
        .authorized_devices
        .iter()
        .position(|d| d.id == device_id && d.tenant_id == tenant_id)
        .ok_or_else(|| AppError::NotFound("Perangkat tidak ditemukan".into()))?;

    let removed = store.authorized_devices.remove(idx);
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: removed.branch_id,
        actor_name: claims.full_name,
        action: "device_revoked".into(),
        entity_type: "device".into(),
        entity_id: Some(removed.id),
        details: format!("Akses perangkat '{}' dicabut (revoked)", removed.name),
        created_at: Utc::now(),
    });

    Ok(Json(serde_json::json!({
        "ok": true,
        "revoked_id": removed.id
    })))
}
