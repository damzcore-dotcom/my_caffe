use std::fs;
use std::path::PathBuf;
use std::process::Command;

use axum::{
    body::Bytes,
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use chrono::{FixedOffset, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{
    AuditLog, BranchMenuOverride, CafeEvent, CafeFacility, FacilityPackage, KitchenStation,
    LandingPageConfig, MenuItem, MenuVariant, Order, OrderType, ReceiptConfig, RoleCode, WsEvent,
};
use crate::modules::auth::{ensure_roles, ensure_tenant_access, Claims};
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
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "landing".into(),
            },
        )
        .await;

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

    // Strict binary magic-byte validation to block disguised HTML/SVG/script/executable uploads
    let detected_ext = if bytes.len() >= 8
        && bytes[..8] == [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
    {
        "png"
    } else if bytes.len() >= 3 && bytes[..3] == [0xFF, 0xD8, 0xFF] {
        "jpg"
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "webp"
    } else {
        return Err(AppError::BadRequest(
            "File ditolak demi keamanan: hanya gambar asli JPG, PNG, atau WebP yang diizinkan.".into(),
        ));
    };
    let _ = ext;
    let ext = detected_ext;

    let dir = uploads_dir();
    fs::create_dir_all(&dir).map_err(|e| AppError::Internal(e.to_string()))?;

    let filename = format!("{}.{}", Uuid::new_v4(), ext);
    let file_path = dir.join(&filename);
    fs::write(&file_path, &bytes).map_err(|e| AppError::Internal(e.to_string()))?;

    Ok(Json(UploadImageResponse {
        url: format!("/uploads/{}", filename),
        filename,
    }))
}

/// POST /admin/upload-video — Direct MP4/WebM product video upload (up to 60MB) with strict magic-byte check
pub async fn upload_admin_video(
    claims: Claims,
    body: Bytes,
) -> AppResult<Json<UploadImageResponse>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;

    if body.is_empty() {
        return Err(AppError::BadRequest("File video kosong".into()));
    }
    if body.len() > 60 * 1024 * 1024 {
        return Err(AppError::BadRequest(
            "Ukuran video maksimal 60 MB agar lancar diputar di TV Display".into(),
        ));
    }

    // Strict binary magic-byte validation for MP4/MOV (ISO-BMFF 'ftyp') and WebM/MKV (EBML)
    let ext = if body.len() >= 12 && &body[4..8] == b"ftyp" {
        "mp4"
    } else if body.len() >= 4 && body[..4] == [0x1A, 0x45, 0xDF, 0xA3] {
        "webm"
    } else {
        return Err(AppError::BadRequest(
            "Format video ditolak demi keamanan: unggah file video MP4 atau WebM asli.".into(),
        ));
    };

    let dir = uploads_dir();
    fs::create_dir_all(&dir).map_err(|e| AppError::Internal(e.to_string()))?;

    let filename = format!("vid-{}.{}", Uuid::new_v4(), ext);
    let file_path = dir.join(&filename);
    fs::write(&file_path, &body).map_err(|e| AppError::Internal(e.to_string()))?;

    Ok(Json(UploadImageResponse {
        url: format!("/uploads/{}", filename),
        filename,
    }))
}

/// GET /uploads/{filename} — Serves uploaded images & MP4/WebM videos with Range (206 Partial Content) support
pub async fn serve_uploaded_image(
    Path(filename): Path<String>,
    headers: HeaderMap,
) -> impl IntoResponse {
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
            } else if filename.ends_with(".mp4") {
                "video/mp4"
            } else if filename.ends_with(".webm") {
                "video/webm"
            } else {
                "image/jpeg"
            };

            let total_len = bytes.len();
            if let Some(range_hdr) = headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
                if let Some(spec) = range_hdr.strip_prefix("bytes=") {
                    let mut parts = spec.splitn(2, '-');
                    let start = parts
                        .next()
                        .and_then(|s| s.parse::<usize>().ok())
                        .unwrap_or(0);
                    let end = parts
                        .next()
                        .filter(|s| !s.is_empty())
                        .and_then(|s| s.parse::<usize>().ok())
                        .unwrap_or_else(|| total_len.saturating_sub(1))
                        .min(total_len.saturating_sub(1));

                    if start <= end && start < total_len {
                        let slice = bytes[start..=end].to_vec();
                        let content_range = format!("bytes {}-{}/{}", start, end, total_len);
                        let content_len = slice.len().to_string();
                        return (
                            StatusCode::PARTIAL_CONTENT,
                            [
                                (header::CONTENT_TYPE, content_type.to_string()),
                                (header::ACCEPT_RANGES, "bytes".to_string()),
                                (header::CONTENT_RANGE, content_range),
                                (header::CONTENT_LENGTH, content_len),
                                (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_string()),
                            ],
                            slice,
                        )
                            .into_response();
                    }
                }
            }

            (
                StatusCode::OK,
                [
                    (header::CONTENT_TYPE, content_type.to_string()),
                    (header::ACCEPT_RANGES, "bytes".to_string()),
                    (header::CONTENT_LENGTH, total_len.to_string()),
                    (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_string()),
                ],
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

#[derive(Debug, Deserialize)]
pub struct UpsertEventRequest {
    pub branch_id: Option<Uuid>,
    pub title: String,
    pub category: String,
    pub event_date: String,
    pub event_time: String,
    pub location_area: String,
    pub performer_or_host: String,
    pub description: String,
    pub poster_url: Option<String>,
    pub ticket_label: String,
    pub is_featured: Option<bool>,
    pub is_published: Option<bool>,
}

/// GET /public/{cafe_slug}/events — Published upcoming events for Landing Page & TV Display
pub async fn get_public_events(
    Path(cafe_slug): Path<String>,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<CafeEvent>>> {
    let store = state.store.read().await;
    let resolved_slug = if cafe_slug == "kopi-botani" {
        "pendopo-coffee"
    } else {
        cafe_slug.as_str()
    };

    let tenant = store
        .tenants
        .iter()
        .find(|t| t.slug == resolved_slug && t.is_active)
        .ok_or_else(|| AppError::NotFound(format!("Kafe '{}' tidak ditemukan", cafe_slug)))?;

    let mut list: Vec<CafeEvent> = store
        .events
        .iter()
        .filter(|e| e.tenant_id == tenant.id && e.is_published)
        .cloned()
        .collect();
    list.sort_by(|a, b| b.is_featured.cmp(&a.is_featured).then(b.created_at.cmp(&a.created_at)));
    Ok(Json(list))
}

/// GET /admin/events — All events (published & draft) for Admin/Owner management
pub async fn list_admin_events(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<CafeEvent>>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let store = state.store.read().await;
    let mut list: Vec<CafeEvent> = store
        .events
        .iter()
        .filter(|e| e.tenant_id == tenant_id)
        .cloned()
        .collect();
    list.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(Json(list))
}

/// POST /admin/events — Create a new cafe event (Live Music, Nobar Bola, Workshop, etc.)
pub async fn create_admin_event(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<UpsertEventRequest>,
) -> AppResult<Json<CafeEvent>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    if payload.title.trim().is_empty() {
        return Err(AppError::BadRequest("Judul event wajib diisi".into()));
    }

    let event = CafeEvent {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: payload.branch_id,
        title: payload.title.trim().to_string(),
        category: if payload.category.trim().is_empty() {
            "Live Music".to_string()
        } else {
            payload.category.trim().to_string()
        },
        event_date: payload.event_date.trim().to_string(),
        event_time: payload.event_time.trim().to_string(),
        location_area: payload.location_area.trim().to_string(),
        performer_or_host: payload.performer_or_host.trim().to_string(),
        description: payload.description.trim().to_string(),
        poster_url: payload
            .poster_url
            .filter(|u| !u.trim().is_empty())
            .unwrap_or_else(|| "/images/pendopo/dusk-garden.jpg".to_string()),
        ticket_label: payload.ticket_label.trim().to_string(),
        is_featured: payload.is_featured.unwrap_or(false),
        is_published: payload.is_published.unwrap_or(true),
        created_at: Utc::now(),
    };

    let mut store = state.store.write().await;
    store.events.push(event.clone());
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: event.branch_id,
        actor_name: claims.full_name,
        action: "event_created".into(),
        entity_type: "event".into(),
        entity_id: Some(event.id),
        details: format!("Event baru dibuat: {} ({})", event.title, event.category),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "event".into(),
            },
        )
        .await;

    Ok(Json(event))
}

/// PATCH /admin/events/{event_id} — Update an event or toggle published/featured status
pub async fn update_admin_event(
    claims: Claims,
    Path(event_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpsertEventRequest>,
) -> AppResult<Json<CafeEvent>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let mut store = state.store.write().await;
    let idx = store
        .events
        .iter()
        .position(|e| e.id == event_id && e.tenant_id == tenant_id)
        .ok_or_else(|| AppError::NotFound("Event tidak ditemukan".into()))?;

    let ev = &mut store.events[idx];
    if !payload.title.trim().is_empty() {
        ev.title = payload.title.trim().to_string();
    }
    if !payload.category.trim().is_empty() {
        ev.category = payload.category.trim().to_string();
    }
    ev.branch_id = payload.branch_id;
    ev.event_date = payload.event_date.trim().to_string();
    ev.event_time = payload.event_time.trim().to_string();
    ev.location_area = payload.location_area.trim().to_string();
    ev.performer_or_host = payload.performer_or_host.trim().to_string();
    ev.description = payload.description.trim().to_string();
    if let Some(u) = payload.poster_url.filter(|s| !s.trim().is_empty()) {
        ev.poster_url = u;
    }
    ev.ticket_label = payload.ticket_label.trim().to_string();
    if let Some(f) = payload.is_featured {
        ev.is_featured = f;
    }
    if let Some(p) = payload.is_published {
        ev.is_published = p;
    }

    let updated = ev.clone();
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: updated.branch_id,
        actor_name: claims.full_name,
        action: "event_updated".into(),
        entity_type: "event".into(),
        entity_id: Some(updated.id),
        details: format!("Event diperbarui: {}", updated.title),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "event".into(),
            },
        )
        .await;

    Ok(Json(updated))
}

/// DELETE /admin/events/{event_id} — Delete an event
pub async fn delete_admin_event(
    claims: Claims,
    Path(event_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<serde_json::Value>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let mut store = state.store.write().await;
    let idx = store
        .events
        .iter()
        .position(|e| e.id == event_id && e.tenant_id == tenant_id)
        .ok_or_else(|| AppError::NotFound("Event tidak ditemukan".into()))?;

    let removed = store.events.remove(idx);
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: removed.branch_id,
        actor_name: claims.full_name,
        action: "event_deleted".into(),
        entity_type: "event".into(),
        entity_id: Some(removed.id),
        details: format!("Event dihapus: {}", removed.title),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "event".into(),
            },
        )
        .await;

    Ok(Json(serde_json::json!({ "ok": true, "deleted_id": removed.id })))
}

// =============================================================================
// DYNAMIC CAFE FACILITIES CMS (Karaoke, Billiard, Meeting Room, VIP, etc.)
// Multi-tenant SaaS: Any cafe can add/edit/hide facilities & sync them to POS Menu!
// =============================================================================

#[derive(Debug, Deserialize)]
pub struct CreateFacilityRequest {
    pub branch_id: Option<Uuid>,
    pub name: String,
    pub category: String,
    pub tagline: Option<String>,
    pub description: Option<String>,
    pub base_price: i64,
    pub pricing_unit: Option<String>,
    pub capacity_label: Option<String>,
    pub operating_hours: Option<String>,
    pub location_area: Option<String>,
    pub highlights: Option<Vec<String>>,
    pub packages: Option<Vec<FacilityPackage>>,
    pub image_url: Option<String>,
    pub is_bookable: Option<bool>,
    pub show_in_menu: Option<bool>,
    pub is_featured: Option<bool>,
    pub is_published: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateFacilityRequest {
    pub branch_id: Option<Uuid>,
    pub name: Option<String>,
    pub category: Option<String>,
    pub tagline: Option<String>,
    pub description: Option<String>,
    pub base_price: Option<i64>,
    pub pricing_unit: Option<String>,
    pub capacity_label: Option<String>,
    pub operating_hours: Option<String>,
    pub location_area: Option<String>,
    pub highlights: Option<Vec<String>>,
    pub packages: Option<Vec<FacilityPackage>>,
    pub image_url: Option<String>,
    pub is_bookable: Option<bool>,
    pub show_in_menu: Option<bool>,
    pub is_featured: Option<bool>,
    pub is_published: Option<bool>,
}

fn build_facility_menu_variants(base_price: i64, packages: &[FacilityPackage]) -> Vec<MenuVariant> {
    if packages.is_empty() {
        return vec![];
    }
    packages
        .iter()
        .enumerate()
        .map(|(i, p)| MenuVariant {
            id: Uuid::new_v4(),
            group_name: "Pilihan Paket".into(),
            option_name: if p.duration_or_note.trim().is_empty() {
                p.name.clone()
            } else {
                format!("{} ({})", p.name, p.duration_or_note)
            },
            price_delta: (p.price - base_price).max(0),
            is_default: i == 0,
        })
        .collect()
}

/// GET /public/{cafe_slug}/facilities — Public list of published cafe facilities for Landing Page
pub async fn get_public_facilities(
    Path(cafe_slug): Path<String>,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<CafeFacility>>> {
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

    let mut list: Vec<CafeFacility> = store
        .facilities
        .iter()
        .filter(|f| f.tenant_id == tenant.id && f.is_published)
        .cloned()
        .collect();
    list.sort_by(|a, b| {
        b.is_featured
            .cmp(&a.is_featured)
            .then_with(|| a.created_at.cmp(&b.created_at))
    });
    Ok(Json(list))
}

/// GET /admin/facilities — Admin list of all facilities (published & hidden drafts)
pub async fn list_admin_facilities(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<CafeFacility>>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let store = state.store.read().await;
    let mut list: Vec<CafeFacility> = store
        .facilities
        .iter()
        .filter(|f| f.tenant_id == tenant_id)
        .cloned()
        .collect();
    list.sort_by(|a, b| {
        b.is_featured
            .cmp(&a.is_featured)
            .then_with(|| b.created_at.cmp(&a.created_at))
    });
    Ok(Json(list))
}

/// POST /admin/facilities — Create any new facility (Karaoke, Billiard, Meeting Room, etc.) + optional Menu/POS sync
pub async fn create_admin_facility(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<CreateFacilityRequest>,
) -> AppResult<Json<CafeFacility>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let name = payload.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::BadRequest("Nama fasilitas wajib diisi".into()));
    }
    if payload.base_price < 0 {
        return Err(AppError::BadRequest("Harga fasilitas tidak boleh negatif".into()));
    }

    let category = if payload.category.trim().is_empty() {
        "Fasilitas".to_string()
    } else {
        payload.category.trim().to_string()
    };
    let pricing_unit = payload
        .pricing_unit
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| if payload.base_price == 0 { "gratis".into() } else { "per jam".into() });
    let image_url = payload
        .image_url
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=900&q=80"
                .to_string()
        });
    let highlights: Vec<String> = payload
        .highlights
        .unwrap_or_default()
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let packages: Vec<FacilityPackage> = payload
        .packages
        .unwrap_or_default()
        .into_iter()
        .filter(|p| !p.name.trim().is_empty() && p.price >= 0)
        .collect();
    let show_in_menu = payload.show_in_menu.unwrap_or(payload.base_price > 0);
    let description = payload.description.unwrap_or_default().trim().to_string();

    let mut store = state.store.write().await;
    let default_branch_id = payload.branch_id.or_else(|| {
        store
            .branches
            .iter()
            .find(|b| b.tenant_id == tenant_id)
            .map(|b| b.id)
    });

    let mut linked_menu_id: Option<Uuid> = None;
    if show_in_menu {
        let menu_id = Uuid::new_v4();
        let sku = format!("FAS-{}", &menu_id.to_string()[..6].to_uppercase());
        let menu_category = format!("Fasilitas & {}", category);
        let variants = build_facility_menu_variants(payload.base_price, &packages);

        store.menus.push(MenuItem {
            id: menu_id,
            tenant_id,
            sku,
            name: format!("{} ({})", name, pricing_unit),
            category: menu_category,
            station: KitchenStation::Bar,
            description: if description.is_empty() {
                format!("Layanan fasilitas {} ({})", category, pricing_unit)
            } else {
                description.clone()
            },
            base_price: payload.base_price,
            cost_of_goods: (payload.base_price * 15) / 100,
            prep_minutes: 5,
            image_url: image_url.clone(),
            allergens: vec![],
            recipe_steps: vec![format!("Siapkan area/ruangan fasilitas '{}'", name)],
            recipe_specs: vec![],
            variants,
            is_best_seller_pinned: payload.is_featured.unwrap_or(false),
            sales_30d: 0,
        });

        if let Some(bid) = default_branch_id {
            store.branch_menu_overrides.push(BranchMenuOverride {
                branch_id: bid,
                menu_id,
                price_override: None,
                is_available: payload.is_published.unwrap_or(true),
                stock_portion: None,
            });
        }
        linked_menu_id = Some(menu_id);
    }

    let fac = CafeFacility {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: default_branch_id,
        name: name.clone(),
        category: category.clone(),
        tagline: payload.tagline.unwrap_or_default().trim().to_string(),
        description,
        base_price: payload.base_price,
        pricing_unit,
        capacity_label: payload
            .capacity_label
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "4–8 Orang".into()),
        operating_hours: payload
            .operating_hours
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "10:00 – 22:00 WIB".into()),
        location_area: payload
            .location_area
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Area Utama Kafe".into()),
        highlights,
        packages,
        image_url,
        is_bookable: payload.is_bookable.unwrap_or(true),
        show_in_menu,
        linked_menu_id,
        is_featured: payload.is_featured.unwrap_or(false),
        is_published: payload.is_published.unwrap_or(true),
        created_at: Utc::now(),
    };

    store.facilities.push(fac.clone());
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: fac.branch_id,
        actor_name: claims.full_name,
        action: "facility_created".into(),
        entity_type: "facility".into(),
        entity_id: Some(fac.id),
        details: format!(
            "Fasilitas baru '{}' ({} • Rp{} {}) ditambahkan{}",
            fac.name,
            fac.category,
            fac.base_price,
            fac.pricing_unit,
            if fac.show_in_menu { " & sinkron ke Menu POS" } else { "" }
        ),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(fac))
}

/// PATCH /admin/facilities/{facility_id} — Update facility info, packages, pricing & keep linked POS menu in sync
pub async fn update_admin_facility(
    claims: Claims,
    Path(facility_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpdateFacilityRequest>,
) -> AppResult<Json<CafeFacility>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let mut store = state.store.write().await;
    let idx = store
        .facilities
        .iter()
        .position(|f| f.id == facility_id && f.tenant_id == tenant_id)
        .ok_or_else(|| AppError::NotFound("Fasilitas tidak ditemukan".into()))?;

    {
        let fac = &mut store.facilities[idx];
        if let Some(v) = payload.branch_id {
            fac.branch_id = Some(v);
        }
        if let Some(v) = payload.name {
            if !v.trim().is_empty() {
                fac.name = v.trim().to_string();
            }
        }
        if let Some(v) = payload.category {
            if !v.trim().is_empty() {
                fac.category = v.trim().to_string();
            }
        }
        if let Some(v) = payload.tagline {
            fac.tagline = v.trim().to_string();
        }
        if let Some(v) = payload.description {
            fac.description = v.trim().to_string();
        }
        if let Some(v) = payload.base_price {
            fac.base_price = v.max(0);
        }
        if let Some(v) = payload.pricing_unit {
            if !v.trim().is_empty() {
                fac.pricing_unit = v.trim().to_string();
            }
        }
        if let Some(v) = payload.capacity_label {
            fac.capacity_label = v.trim().to_string();
        }
        if let Some(v) = payload.operating_hours {
            fac.operating_hours = v.trim().to_string();
        }
        if let Some(v) = payload.location_area {
            fac.location_area = v.trim().to_string();
        }
        if let Some(v) = payload.highlights {
            fac.highlights = v
                .into_iter()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();
        }
        if let Some(v) = payload.packages {
            fac.packages = v
                .into_iter()
                .filter(|p| !p.name.trim().is_empty() && p.price >= 0)
                .collect();
        }
        if let Some(v) = payload.image_url {
            if !v.trim().is_empty() {
                fac.image_url = v.trim().to_string();
            }
        }
        if let Some(v) = payload.is_bookable {
            fac.is_bookable = v;
        }
        if let Some(v) = payload.show_in_menu {
            fac.show_in_menu = v;
        }
        if let Some(v) = payload.is_featured {
            fac.is_featured = v;
        }
        if let Some(v) = payload.is_published {
            fac.is_published = v;
        }
    }

    // Sync linked MenuItem in POS/Menu catalog
    let fac_snapshot = store.facilities[idx].clone();
    if fac_snapshot.show_in_menu {
        let menu_category = format!("Fasilitas & {}", fac_snapshot.category);
        let variants = build_facility_menu_variants(fac_snapshot.base_price, &fac_snapshot.packages);
        if let Some(mid) = fac_snapshot.linked_menu_id {
            if let Some(m) = store.menus.iter_mut().find(|m| m.id == mid) {
                m.name = format!("{} ({})", fac_snapshot.name, fac_snapshot.pricing_unit);
                m.category = menu_category;
                m.description = fac_snapshot.description.clone();
                m.base_price = fac_snapshot.base_price;
                m.image_url = fac_snapshot.image_url.clone();
                m.variants = variants;
                m.is_best_seller_pinned = fac_snapshot.is_featured;
            }
            if let Some(ov) = store
                .branch_menu_overrides
                .iter_mut()
                .find(|o| o.menu_id == mid)
            {
                ov.is_available = fac_snapshot.is_published;
            }
        } else {
            let new_mid = Uuid::new_v4();
            store.menus.push(MenuItem {
                id: new_mid,
                tenant_id,
                sku: format!("FAS-{}", &new_mid.to_string()[..6].to_uppercase()),
                name: format!("{} ({})", fac_snapshot.name, fac_snapshot.pricing_unit),
                category: menu_category,
                station: KitchenStation::Bar,
                description: fac_snapshot.description.clone(),
                base_price: fac_snapshot.base_price,
                cost_of_goods: (fac_snapshot.base_price * 15) / 100,
                prep_minutes: 5,
                image_url: fac_snapshot.image_url.clone(),
                allergens: vec![],
                recipe_steps: vec![format!("Siapkan area/ruangan fasilitas '{}'", fac_snapshot.name)],
                recipe_specs: vec![],
                variants,
                is_best_seller_pinned: fac_snapshot.is_featured,
                sales_30d: 0,
            });
            if let Some(bid) = fac_snapshot.branch_id.or_else(|| {
                store
                    .branches
                    .iter()
                    .find(|b| b.tenant_id == tenant_id)
                    .map(|b| b.id)
            }) {
                store.branch_menu_overrides.push(BranchMenuOverride {
                    branch_id: bid,
                    menu_id: new_mid,
                    price_override: None,
                    is_available: fac_snapshot.is_published,
                    stock_portion: None,
                });
            }
            store.facilities[idx].linked_menu_id = Some(new_mid);
        }
    } else if let Some(mid) = fac_snapshot.linked_menu_id {
        // Hide from Menu/POS if show_in_menu turned off
        if let Some(ov) = store
            .branch_menu_overrides
            .iter_mut()
            .find(|o| o.menu_id == mid)
        {
            ov.is_available = false;
        }
    }

    let updated = store.facilities[idx].clone();
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: updated.branch_id,
        actor_name: claims.full_name,
        action: "facility_updated".into(),
        entity_type: "facility".into(),
        entity_id: Some(updated.id),
        details: format!(
            "Fasilitas '{}' diperbarui (Rp{} {})",
            updated.name, updated.base_price, updated.pricing_unit
        ),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(updated))
}

/// DELETE /admin/facilities/{facility_id} — Delete facility & remove linked POS menu item if synced
pub async fn delete_admin_facility(
    claims: Claims,
    Path(facility_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<serde_json::Value>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let mut store = state.store.write().await;
    let idx = store
        .facilities
        .iter()
        .position(|f| f.id == facility_id && f.tenant_id == tenant_id)
        .ok_or_else(|| AppError::NotFound("Fasilitas tidak ditemukan".into()))?;

    let removed = store.facilities.remove(idx);
    if let Some(mid) = removed.linked_menu_id {
        store.menus.retain(|m| m.id != mid);
        store.branch_menu_overrides.retain(|o| o.menu_id != mid);
    }

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: removed.branch_id,
        actor_name: claims.full_name,
        action: "facility_deleted".into(),
        entity_type: "facility".into(),
        entity_id: Some(removed.id),
        details: format!("Fasilitas dihapus: {}", removed.name),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(serde_json::json!({ "ok": true, "deleted_id": removed.id })))
}

// =============================================================================
// NATIVE SILENT THERMAL RECEIPT PRINTING (Direct to Windows Default Printer)
// =============================================================================

#[derive(Debug, Clone, Serialize)]
pub struct SystemPrinterInfo {
    pub name: String,
    pub is_default: bool,
    pub is_virtual: bool,
}

#[derive(Debug, Serialize)]
pub struct PrinterListResponse {
    pub default_printer: Option<String>,
    pub printers: Vec<SystemPrinterInfo>,
}

#[derive(Debug, Deserialize)]
pub struct PrintReceiptRequest {
    pub order: Order,
    pub cashier_name: String,
    pub payment_method: String,
    #[serde(default)]
    pub cash_received: Option<i64>,
    #[serde(default)]
    pub change_amount: Option<i64>,
    #[serde(default)]
    pub printer_name_override: Option<String>,
    #[serde(default)]
    pub receipt_config_override: Option<ReceiptConfig>,
}

#[derive(Debug, Serialize)]
pub struct PrintReceiptResponse {
    pub ok: bool,
    pub printed_silently: bool,
    pub printer_name: String,
    pub is_virtual_printer: bool,
    pub saved_file_path: Option<String>,
    pub message: String,
}

fn is_virtual_printer_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.contains("print to pdf")
        || lower.contains("xps document writer")
        || lower.contains("onenote")
        || lower == "fax"
        || lower.contains("pdfcreator")
        || lower.contains("adobe pdf")
        || lower.contains("foxit")
}

fn format_rp_receipt(amount: i64) -> String {
    let neg = amount < 0;
    let digits = amount.unsigned_abs().to_string();
    let mut out = String::new();
    let len = digits.len();
    for (idx, ch) in digits.chars().enumerate() {
        if idx > 0 && (len - idx) % 3 == 0 {
            out.push('.');
        }
        out.push(ch);
    }
    if neg {
        format!("-Rp{}", out)
    } else {
        format!("Rp{}", out)
    }
}

fn center_line(text: &str, width: usize) -> String {
    let trimmed = text.trim();
    let char_len = trimmed.chars().count();
    if char_len >= width {
        return trimmed.chars().take(width).collect();
    }
    let pad = (width - char_len) / 2;
    format!("{}{}", " ".repeat(pad), trimmed)
}

fn lr_line(left: &str, right: &str, width: usize) -> String {
    let l_len = left.chars().count();
    let r_len = right.chars().count();
    if l_len + r_len + 1 >= width {
        let max_left = width.saturating_sub(r_len + 1);
        let l_trunc: String = left.chars().take(max_left).collect();
        return format!("{} {}", l_trunc, right);
    }
    let spaces = width - l_len - r_len;
    format!("{}{}{}", left, " ".repeat(spaces), right)
}

fn wrap_lines(text: &str, width: usize) -> Vec<String> {
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in text.split_whitespace() {
        let w_len = word.chars().count();
        let c_len = current.chars().count();
        if current.is_empty() {
            current.push_str(word);
        } else if c_len + 1 + w_len <= width {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(current);
            current = word.to_string();
        }
    }
    if !current.is_empty() {
        lines.push(current);
    }
    if lines.is_empty() {
        lines.push(String::new());
    }
    lines
}

fn render_thermal_receipt_text(cfg: &ReceiptConfig, req: &PrintReceiptRequest) -> String {
    let width: usize = if cfg.paper_width_mm == 80 { 42 } else { 32 };
    let dash = "-".repeat(width);
    let eq = "=".repeat(width);
    let mut lines: Vec<String> = Vec::new();

    // Header
    lines.push(center_line(&cfg.store_name, width));
    if !cfg.branch_subtitle.trim().is_empty() {
        lines.push(center_line(&cfg.branch_subtitle, width));
    }
    if !cfg.address_line1.trim().is_empty() {
        for l in wrap_lines(&cfg.address_line1, width) {
            lines.push(center_line(&l, width));
        }
    }
    if !cfg.address_line2.trim().is_empty() {
        for l in wrap_lines(&cfg.address_line2, width) {
            lines.push(center_line(&l, width));
        }
    }
    if !cfg.phone.trim().is_empty() {
        lines.push(center_line(&cfg.phone, width));
    }
    lines.push(dash.clone());

    // Meta
    let wib = FixedOffset::east_opt(7 * 3600).unwrap();
    let waktu = req
        .order
        .created_at
        .with_timezone(&wib)
        .format("%d/%m/%Y %H:%M")
        .to_string();
    lines.push(lr_line("No", &req.order.order_number, width));
    lines.push(lr_line("Waktu", &waktu, width));
    if cfg.show_cashier_name {
        lines.push(lr_line("Kasir", &req.cashier_name, width));
    }
    if cfg.show_table_info {
        let mode_label = match req.order.order_type {
            OrderType::Takeaway => "Take Away",
            OrderType::BookingPreorder => "Booking",
            OrderType::DineIn => "Dine-In",
        };
        let tbl = format!(
            "{} ({})",
            req.order.table_label.as_deref().unwrap_or("Take Away"),
            mode_label
        );
        lines.push(lr_line("Meja", &tbl, width));
    }
    lines.push(dash.clone());

    // Items
    for item in &req.order.items {
        for l in wrap_lines(&item.menu_name, width) {
            lines.push(l);
        }
        let qty_price = format!(" {} x {}", item.quantity, format_rp_receipt(item.unit_price));
        let line_total = format_rp_receipt(item.unit_price * item.quantity as i64);
        lines.push(lr_line(&qty_price, &line_total, width));
        if cfg.show_item_notes {
            if let Some(note) = &item.allergy_note {
                if !note.trim().is_empty() {
                    for l in wrap_lines(&format!("  * {}", note.trim()), width) {
                        lines.push(l);
                    }
                }
            }
        }
    }
    lines.push(dash.clone());

    // Tax & Subtotal
    if cfg.show_tax_breakdown {
        lines.push(lr_line("Subtotal", &format_rp_receipt(req.order.subtotal), width));
        if req.order.discount_amount > 0 {
            let disc_label = match req.order.promo_code.as_deref().map(str::trim) {
                Some(code) if !code.is_empty() => format!("Diskon ({})", code),
                _ => "Potongan / DP".to_string(),
            };
            lines.push(lr_line(
                &disc_label,
                &format!("-{}", format_rp_receipt(req.order.discount_amount)),
                width,
            ));
        }
        if req.order.service_charge > 0 {
            lines.push(lr_line(
                "Service Charge",
                &format_rp_receipt(req.order.service_charge),
                width,
            ));
        }
        if req.order.pbjt_tax > 0 {
            lines.push(lr_line(
                "PBJT Restoran",
                &format_rp_receipt(req.order.pbjt_tax),
                width,
            ));
        }
    }

    lines.push(eq);
    lines.push(lr_line(
        "TOTAL",
        &format_rp_receipt(req.order.grand_total),
        width,
    ));
    let paid_amt = req.cash_received.unwrap_or(req.order.grand_total);
    lines.push(lr_line(
        &format!("Bayar ({})", req.payment_method),
        &format_rp_receipt(paid_amt),
        width,
    ));
    if let Some(chg) = req.change_amount {
        lines.push(lr_line("Kembali", &format_rp_receipt(chg), width));
    }

    // Wi-Fi
    if cfg.show_wifi_info && !cfg.wifi_name.trim().is_empty() {
        lines.push(dash.clone());
        lines.push(center_line("FREE WI-FI", width));
        let wifi_str = format!("SSID: {} | Pass: {}", cfg.wifi_name, cfg.wifi_password);
        for l in wrap_lines(&wifi_str, width) {
            lines.push(center_line(&l, width));
        }
    }

    // Footer
    lines.push(dash);
    if cfg.show_kitchen_status {
        lines.push(center_line("*** LUNAS - TERKIRIM KE DAPUR ***", width));
    }
    if !cfg.footer_line1.trim().is_empty() {
        for l in wrap_lines(&cfg.footer_line1, width) {
            lines.push(center_line(&l, width));
        }
    }
    if !cfg.footer_line2.trim().is_empty() {
        for l in wrap_lines(&cfg.footer_line2, width) {
            lines.push(center_line(&l, width));
        }
    }
    lines.push(String::new());
    lines.push(String::new());

    lines.join("\r\n")
}

#[cfg(target_os = "windows")]
fn run_powershell_hidden(args: &[&str]) -> Result<std::process::Output, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    Command::new("powershell.exe")
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Gagal menjalankan PowerShell printer: {}", e))
}

#[cfg(not(target_os = "windows"))]
fn run_powershell_hidden(_args: &[&str]) -> Result<std::process::Output, String> {
    Err("Direct Windows printing hanya berjalan di OS Windows".into())
}

fn query_windows_printers() -> PrinterListResponse {
    if !cfg!(target_os = "windows") {
        return PrinterListResponse {
            default_printer: None,
            printers: vec![],
        };
    }

    let script = r#"
Add-Type -AssemblyName System.Drawing
$defSettings = New-Object System.Drawing.Printing.PrinterSettings
$defName = $defSettings.PrinterName
$list = @()
foreach ($p in [System.Drawing.Printing.PrinterSettings]::InstalledPrinters) {
    $list += [PSCustomObject]@{ name = [string]$p; is_default = ([string]$p -eq [string]$defName) }
}
@{ default_printer = $defName; printers = $list } | ConvertTo-Json -Compress -Depth 4
"#;

    let output = match run_powershell_hidden(&["-NoProfile", "-NonInteractive", "-Command", script]) {
        Ok(o) if o.status.success() => o,
        _ => {
            return PrinterListResponse {
                default_printer: None,
                printers: vec![],
            };
        }
    };

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let parsed: serde_json::Value = match serde_json::from_str(&stdout) {
        Ok(v) => v,
        Err(_) => {
            return PrinterListResponse {
                default_printer: None,
                printers: vec![],
            };
        }
    };

    let default_printer = parsed
        .get("default_printer")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.trim().is_empty());

    let mut printers = Vec::new();
    if let Some(arr) = parsed.get("printers").and_then(|v| v.as_array()) {
        for item in arr {
            if let Some(name) = item.get("name").and_then(|v| v.as_str()) {
                let is_default = item
                    .get("is_default")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                printers.push(SystemPrinterInfo {
                    name: name.to_string(),
                    is_default,
                    is_virtual: is_virtual_printer_name(name),
                });
            }
        }
    } else if let Some(obj) = parsed.get("printers").and_then(|v| v.as_object()) {
        if let Some(name) = obj.get("name").and_then(|v| v.as_str()) {
            let is_default = obj
                .get("is_default")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            printers.push(SystemPrinterInfo {
                name: name.to_string(),
                is_default,
                is_virtual: is_virtual_printer_name(name),
            });
        }
    }

    // Sort: default printer first, then physical printers, then virtual printers
    printers.sort_by(|a, b| {
        b.is_default
            .cmp(&a.is_default)
            .then(a.is_virtual.cmp(&b.is_virtual))
            .then(a.name.cmp(&b.name))
    });

    PrinterListResponse {
        default_printer,
        printers,
    }
}

fn execute_silent_windows_print(
    receipt_text: &str,
    paper_width_mm: u16,
    requested_printer: &str,
    order_number: &str,
) -> Result<PrintReceiptResponse, String> {
    if !cfg!(target_os = "windows") {
        return Err("Cetak langsung hanya tersedia di Windows".into());
    }

    let safe_order: String = order_number
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '_' })
        .collect();
    let stamp = Utc::now().format("%Y%m%d-%H%M%S").to_string();
    let run_id = Uuid::new_v4().to_string();

    let tmp_dir = std::env::temp_dir();
    let txt_path = tmp_dir.join(format!("mycaffe-receipt-{}.txt", run_id));
    let ps_path = tmp_dir.join(format!("mycaffe-print-{}.ps1", run_id));

    fs::write(&txt_path, receipt_text)
        .map_err(|e| format!("Gagal menulis file sementara struk: {}", e))?;

    // Output directory for virtual printer (Microsoft Print to PDF) so ZERO Save-As dialog pops up
    let archive_dir = PathBuf::from("struk-tercetak");
    let _ = fs::create_dir_all(&archive_dir);
    let abs_archive = fs::canonicalize(&archive_dir).unwrap_or(archive_dir);
    let pdf_out_path = abs_archive.join(format!("STRUK-{}-{}.pdf", safe_order, stamp));
    let txt_archive_path = abs_archive.join(format!("STRUK-{}-{}.txt", safe_order, stamp));

    let ps_script = r#"
param(
    [string]$TextPath,
    [int]$WidthMm,
    [string]$RequestedPrinter,
    [string]$PdfOutPath,
    [string]$TxtOutPath
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$lines = [System.IO.File]::ReadAllLines($TextPath, [System.Text.Encoding]::UTF8)
$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.DocumentName = "Pendopo Coffee Struk"
$doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController

if (-not [string]::IsNullOrWhiteSpace($RequestedPrinter)) {
    $doc.PrinterSettings.PrinterName = $RequestedPrinter
}

$targetPrinter = [string]$doc.PrinterSettings.PrinterName
if (-not $doc.PrinterSettings.IsValid) {
    throw "Printer '$targetPrinter' tidak ditemukan atau tidak siap di Windows."
}

$lower = $targetPrinter.ToLowerInvariant()
$isPdf = $lower.Contains("print to pdf")
$isOtherVirtual = $lower.Contains("xps document writer") -or $lower.Contains("onenote") -or ($lower -eq "fax")

if ($isOtherVirtual) {
    [System.IO.File]::Copy($TextPath, $TxtOutPath, $true)
    @{
        printer_name = $targetPrinter
        is_virtual = $true
        saved_file = $TxtOutPath
    } | ConvertTo-Json -Compress
    exit 0
}

$fontSize = if ($WidthMm -ge 80) { 8.2 } else { 7.5 }
$paperW = if ($WidthMm -ge 80) { 315 } else { 228 }
$lineHeight = [int][Math]::Ceiling($fontSize * 1.65)
$paperH = [Math]::Max(300, ($lines.Count * $lineHeight) + 60)

$doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(6, 6, 8, 8)
if (-not $isPdf) {
    $doc.DefaultPageSettings.PaperSize = New-Object System.Drawing.Printing.PaperSize("ThermalReceipt", $paperW, $paperH)
} else {
    $doc.PrinterSettings.PrintToFile = $true
    $doc.PrinterSettings.PrintFileName = $PdfOutPath
}

$script:lineIndex = 0
$font = New-Object System.Drawing.Font("Consolas", $fontSize, [System.Drawing.FontStyle]::Regular)

$handler = [System.Drawing.Printing.PrintPageEventHandler]{
    param($sender, $ev)
    $y = [float]$ev.MarginBounds.Top
    $left = [float]$ev.MarginBounds.Left
    $lh = $font.GetHeight($ev.Graphics) + 1.0
    while ($script:lineIndex -lt $lines.Count) {
        if ($isPdf -and ($y + $lh -gt $ev.MarginBounds.Bottom)) {
            $ev.HasMorePages = $true
            return
        }
        $ev.Graphics.DrawString($lines[$script:lineIndex], $font, [System.Drawing.Brushes]::Black, $left, $y)
        $y += $lh
        $script:lineIndex++
    }
    $ev.HasMorePages = $false
}

$doc.add_PrintPage($handler)
try {
    $doc.Print()
} finally {
    $font.Dispose()
    $doc.Dispose()
}

@{
    printer_name = $targetPrinter
    is_virtual = $isPdf
    saved_file = if ($isPdf) { $PdfOutPath } else { $null }
} | ConvertTo-Json -Compress
"#;

    fs::write(&ps_path, ps_script)
        .map_err(|e| format!("Gagal membuat skrip cetak sementara: {}", e))?;

    let width_str = paper_width_mm.to_string();
    let txt_str = txt_path.to_string_lossy().to_string();
    let ps_str = ps_path.to_string_lossy().to_string();
    let pdf_str = pdf_out_path.to_string_lossy().to_string();
    let txt_arc_str = txt_archive_path.to_string_lossy().to_string();

    let output = run_powershell_hidden(&[
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        &ps_str,
        "-TextPath",
        &txt_str,
        "-WidthMm",
        &width_str,
        "-RequestedPrinter",
        requested_printer,
        "-PdfOutPath",
        &pdf_str,
        "-TxtOutPath",
        &txt_arc_str,
    ]);

    let _ = fs::remove_file(&txt_path);
    let _ = fs::remove_file(&ps_path);

    let output = output?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "Printer gagal merespons perintah cetak langsung.".into()
        } else {
            stderr
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let parsed: serde_json::Value = serde_json::from_str(&stdout).unwrap_or_default();
    let printer_name = parsed
        .get("printer_name")
        .and_then(|v| v.as_str())
        .unwrap_or(if requested_printer.is_empty() {
            "Default Printer Windows"
        } else {
            requested_printer
        })
        .to_string();
    let is_virtual = parsed
        .get("is_virtual")
        .and_then(|v| v.as_bool())
        .unwrap_or_else(|| is_virtual_printer_name(&printer_name));
    let saved_file = parsed
        .get("saved_file")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let message = if is_virtual {
        format!(
            "Struk dicetak otomatis tanpa dialog ke '{}' (tersimpan di folder struk-tercetak). Hubungkan/pilih printer thermal fisik agar langsung keluar ke kertas.",
            printer_name
        )
    } else {
        format!("Struk langsung dicetak ke printer '{}'!", printer_name)
    };

    Ok(PrintReceiptResponse {
        ok: true,
        printed_silently: true,
        printer_name,
        is_virtual_printer: is_virtual,
        saved_file_path: saved_file,
        message,
    })
}

/// GET /admin/printers — List Windows printers installed on this POS machine
pub async fn list_system_printers(claims: Claims) -> AppResult<Json<PrinterListResponse>> {
    ensure_roles(
        &claims,
        &[RoleCode::Owner, RoleCode::BranchManager, RoleCode::Cashier],
    )?;

    let res = tokio::task::spawn_blocking(query_windows_printers)
        .await
        .map_err(|_| AppError::Internal("Gagal membaca daftar printer sistem".into()))?;

    Ok(Json(res))
}

/// POST /pos/print-receipt — Silently print thermal receipt directly to Windows default (or configured) printer (Staff JWT required)
pub async fn print_receipt_direct(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<PrintReceiptRequest>,
) -> AppResult<Json<PrintReceiptResponse>> {
    ensure_roles(
        &claims,
        &[RoleCode::Cashier, RoleCode::BranchManager, RoleCode::Owner],
    )?;
    if payload.order.tenant_id != Uuid::nil() {
        ensure_tenant_access(&claims, payload.order.tenant_id)?;
    }
    let cfg = if let Some(override_cfg) = payload.receipt_config_override.clone() {
        override_cfg
    } else {
        let store = state.store.read().await;
        store
            .receipt_configs
            .iter()
            .find(|c| c.tenant_id == payload.order.tenant_id)
            .or_else(|| store.receipt_configs.first())
            .cloned()
            .ok_or_else(|| AppError::NotFound("Konfigurasi struk tidak ditemukan".into()))?
    };

    let receipt_text = render_thermal_receipt_text(&cfg, &payload);
    let target_printer = payload
        .printer_name_override
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(cfg.printer_name.trim())
        .to_string();
    let width_mm = cfg.paper_width_mm;
    let order_number = payload.order.order_number.clone();

    let res = tokio::task::spawn_blocking(move || {
        execute_silent_windows_print(&receipt_text, width_mm, &target_printer, &order_number)
    })
    .await
    .map_err(|_| AppError::Internal("Worker cetak struk terhenti".into()))?
    .map_err(AppError::BadRequest)?;

    Ok(Json(res))
}
