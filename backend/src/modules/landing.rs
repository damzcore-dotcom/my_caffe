use std::fs;
use std::path::PathBuf;

use axum::{
    extract::{Path, State},
    http::{header, StatusCode},
    response::IntoResponse,
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{AuditLog, LandingPageConfig, ReceiptConfig, RoleCode};
use crate::modules::auth::{ensure_roles, Claims};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct UploadImageRequest {
    pub filename: String,
    /// Data URL (e.g. "data:image/jpeg;base64,...") or raw base64 string
    pub data_base64: String,
}

#[derive(Debug, Serialize)]
pub struct UploadImageResponse {
    pub url: String,
    pub filename: String,
}

fn uploads_dir() -> PathBuf {
    PathBuf::from("backend").join("uploads")
}

/// Minimal pure-Rust standard Base64 decoder (zero external crate dependency)
fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let cleaned: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if cleaned.len() % 4 != 0 {
        return Err("Invalid base64 length".into());
    }
    let mut out = Vec::with_capacity((cleaned.len() / 4) * 3);
    let val = |c: u8| -> Result<u8, String> {
        match c {
            b'A'..=b'Z' => Ok(c - b'A'),
            b'a'..=b'z' => Ok(c - b'a' + 26),
            b'0'..=b'9' => Ok(c - b'0' + 52),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err("Invalid base64 character".into()),
        }
    };

    for chunk in cleaned.chunks_exact(4) {
        let a = val(chunk[0])?;
        let b = val(chunk[1])?;
        out.push((a << 2) | (b >> 4));
        if chunk[2] != b'=' {
            let c = val(chunk[2])?;
            out.push((b << 4) | (c >> 2));
            if chunk[3] != b'=' {
                let d = val(chunk[3])?;
                out.push((c << 6) | d);
            }
        }
    }
    Ok(out)
}

/// GET /public/{cafe_slug}/landing — Dynamic Landing Page CMS configuration for buyers
pub async fn get_public_landing(
    Path(cafe_slug): Path<String>,
    State(state): State<AppState>,
) -> AppResult<Json<LandingPageConfig>> {
    let store = state.store.read().await;
    let resolved = if cafe_slug == "kopi-botani" {
        "pendopo-coffee"
    } else {
        cafe_slug.as_str()
    };

    let tenant = store
        .tenants
        .iter()
        .find(|t| t.slug == resolved && t.is_active)
        .ok_or_else(|| AppError::NotFound("Kafe tidak ditemukan".into()))?;

    let cfg = store
        .landing_configs
        .iter()
        .find(|c| c.tenant_id == tenant.id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Konfigurasi landing page tidak ditemukan".into()))?;

    Ok(Json(cfg))
}

/// GET /admin/landing — Fetch Landing Page CMS config for Owner/Manager editor
pub async fn get_admin_landing(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<LandingPageConfig>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let store = state.store.read().await;
    let cfg = store
        .landing_configs
        .iter()
        .find(|c| c.tenant_id == tenant_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Konfigurasi landing page tidak ditemukan".into()))?;

    Ok(Json(cfg))
}

/// PATCH /admin/landing — Save complete Landing Page CMS settings (promo, hero, gallery, story, etc.)
pub async fn update_admin_landing(
    claims: Claims,
    State(state): State<AppState>,
    Json(mut payload): Json<LandingPageConfig>,
) -> AppResult<Json<LandingPageConfig>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    // Enforce tenant_id from JWT so one tenant cannot overwrite another
    payload.tenant_id = tenant_id;
    payload.menu_default_limit = payload.menu_default_limit.clamp(4, 50);

    let mut store = state.store.write().await;

    // Keep Tenant display name synced with brand_name
    if let Some(t) = store.tenants.iter_mut().find(|t| t.id == tenant_id) {
        if !payload.brand_name.trim().is_empty() {
            t.name = payload.brand_name.trim().to_string();
        }
    }

    if let Some(existing) = store
        .landing_configs
        .iter_mut()
        .find(|c| c.tenant_id == tenant_id)
    {
        *existing = payload.clone();
    } else {
        store.landing_configs.push(payload.clone());
    }

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "landing_page_updated".into(),
        entity_type: "landing_page".into(),
        entity_id: None,
        details: format!(
            "Tampilan Landing Page diperbarui ({} foto galeri, promo bar: {})",
            payload.gallery_items.len(),
            if payload.promo_bar_enabled { "Aktif" } else { "Nonaktif" }
        ),
        created_at: Utc::now(),
    });

    Ok(Json(payload))
}

/// POST /admin/upload-image — Direct image upload from Admin computer for Hero, Gallery, Logo, Story, Menu
pub async fn upload_admin_image(
    claims: Claims,
    Json(payload): Json<UploadImageRequest>,
) -> AppResult<Json<UploadImageResponse>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;

    let (ext, b64_part) = if let Some(rest) = payload.data_base64.strip_prefix("data:") {
        let mut split = rest.splitn(2, ',');
        let meta = split.next().unwrap_or("");
        let data = split
            .next()
            .ok_or_else(|| AppError::BadRequest("Format data URL gambar tidak valid".into()))?;
        let ext = if meta.contains("png") {
            "png"
        } else if meta.contains("webp") {
            "webp"
        } else {
            "jpg"
        };
        (ext, data)
    } else {
        let lower = payload.filename.to_lowercase();
        let ext = if lower.ends_with(".png") {
            "png"
        } else if lower.ends_with(".webp") {
            "webp"
        } else {
            "jpg"
        };
        (ext, payload.data_base64.as_str())
    };

    let bytes = decode_base64(b64_part)
        .map_err(|e| AppError::BadRequest(format!("Gagal mendekode gambar: {}", e)))?;

    if bytes.len() > 8 * 1024 * 1024 {
        return Err(AppError::BadRequest(
            "Ukuran gambar maksimal 8 MB".into(),
        ));
    }

    let dir = uploads_dir();
    fs::create_dir_all(&dir).map_err(|e| AppError::Internal(e.to_string()))?;

    let filename = format!("{}.{}", Uuid::new_v4(), ext);
    let file_path = dir.join(&filename);
    fs::write(&file_path, &bytes).map_err(|e| AppError::Internal(e.to_string()))?;

    Ok(Json(UploadImageResponse {
        url: format!("http://127.0.0.1:8080/uploads/{}", filename),
        filename,
    }))
}

/// GET /uploads/{filename} — Serves uploaded images immediately with proper Content-Type
pub async fn serve_uploaded_image(Path(filename): Path<String>) -> impl IntoResponse {
    // Prevent path traversal
    if filename.contains("..") || filename.contains('/') || filename.contains('\\') {
        return (StatusCode::BAD_REQUEST, "Invalid filename").into_response();
    }

    let path = uploads_dir().join(&filename);
    match fs::read(&path) {
        Ok(bytes) => {
            let content_type = if filename.ends_with(".png") {
                "image/png"
            } else if filename.ends_with(".webp") {
                "image/webp"
            } else {
                "image/jpeg"
            };
            (
                StatusCode::OK,
                [(header::CONTENT_TYPE, content_type)],
                bytes,
            )
                .into_response()
        }
        Err(_) => (StatusCode::NOT_FOUND, "File not found").into_response(),
    }
}

/// GET /public/{cafe_slug}/receipt-config — Receipt template used by POS thermal printer
pub async fn get_public_receipt_config(
    Path(cafe_slug): Path<String>,
    State(state): State<AppState>,
) -> AppResult<Json<ReceiptConfig>> {
    let store = state.store.read().await;
    let resolved = if cafe_slug == "kopi-botani" {
        "pendopo-coffee"
    } else {
        cafe_slug.as_str()
    };

    let tenant = store
        .tenants
        .iter()
        .find(|t| t.slug == resolved && t.is_active)
        .ok_or_else(|| AppError::NotFound("Kafe tidak ditemukan".into()))?;

    let cfg = store
        .receipt_configs
        .iter()
        .find(|c| c.tenant_id == tenant.id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Konfigurasi struk tidak ditemukan".into()))?;

    Ok(Json(cfg))
}

/// GET /admin/receipt-config — Fetch receipt template for Owner/Manager editor
pub async fn get_admin_receipt_config(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<ReceiptConfig>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let store = state.store.read().await;
    let cfg = store
        .receipt_configs
        .iter()
        .find(|c| c.tenant_id == tenant_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Konfigurasi struk tidak ditemukan".into()))?;

    Ok(Json(cfg))
}

/// PATCH /admin/receipt-config — Save receipt layout settings (58mm/80mm, header, Wi-Fi, footer)
pub async fn update_admin_receipt_config(
    claims: Claims,
    State(state): State<AppState>,
    Json(mut payload): Json<ReceiptConfig>,
) -> AppResult<Json<ReceiptConfig>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    payload.tenant_id = tenant_id;
    payload.paper_width_mm = if payload.paper_width_mm == 80 { 80 } else { 58 };

    let mut store = state.store.write().await;
    if let Some(existing) = store
        .receipt_configs
        .iter_mut()
        .find(|c| c.tenant_id == tenant_id)
    {
        *existing = payload.clone();
    } else {
        store.receipt_configs.push(payload.clone());
    }

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "receipt_config_updated".into(),
        entity_type: "receipt".into(),
        entity_id: None,
        details: format!(
            "Tampilan struk diperbarui ({}mm • Header: {})",
            payload.paper_width_mm, payload.store_name
        ),
        created_at: Utc::now(),
    });

    Ok(Json(payload))
}
