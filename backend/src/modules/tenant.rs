use axum::{
    extract::{Path, State},
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{
    AuditLog, Branch, DisplayVideoItem, EnabledModules, MerchantTier, NetworkSecurityConfig,
    PaymentGatewaySettings, RoleCode, Tenant, WsEvent,
};
use crate::modules::auth::{ensure_roles, ensure_tenant_access, Claims};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct TenantOverviewResponse {
    pub tenant: Tenant,
    pub branches: Vec<Branch>,
}

#[derive(Debug, Serialize)]
pub struct AdminSettingsResponse {
    pub tenant: Tenant,
    pub payment_gateway: PaymentGatewaySettings,
    pub branches: Vec<Branch>,
    pub network_security: NetworkSecurityConfig,
}

#[derive(Debug, Deserialize)]
pub struct UpdateNetworkSecurityRequest {
    pub local_only_pos_kds: bool,
    pub block_dashboard_from_public: bool,
    pub allowed_staff_ips: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateAppearanceRequest {
    pub name: Option<String>,
    pub tagline: Option<String>,
    pub logo_url: Option<String>,
    pub theme_id: Option<String>,
    pub display_slide_seconds: Option<u16>,
    pub display_items_per_page: Option<u8>,
    pub display_mode: Option<String>,
    pub display_video_muted: Option<bool>,
    pub display_videos: Option<Vec<DisplayVideoItem>>,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePaymentGatewayRequest {
    pub provider: String,
    pub merchant_id: String,
    pub api_key: Option<String>,
    pub environment: String,
    pub merchant_tier: MerchantTier,
    pub qris_enabled: bool,
    pub cash_enabled: bool,
}

#[derive(Debug, Deserialize)]
pub struct UpdateBranchModeRequest {
    pub multi_branch_enabled: bool,
    pub primary_branch_id: Option<Uuid>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateBranchSettingsRequest {
    pub name: Option<String>,
    pub opening_hours: Option<String>,
    pub pbjt_rate_bps: Option<i32>,
    pub service_charge_bps: Option<i32>,
    pub pbjt_borne_by: Option<String>,
    pub service_borne_by: Option<String>,
    pub late_policy_minutes: Option<i32>,
    pub dp_refund_policy: Option<String>,
    pub booking_fee_amount: Option<i64>,
    pub booking_fee_mode: Option<String>,
    pub is_open: Option<bool>,
}

/// Authenticated tenant & branch listing — strictly isolated by JWT tenant_id
pub async fn get_my_tenant(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<TenantOverviewResponse>> {
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Super admin harus memilih tenant secara eksplisit".into()))?;

    let store = state.store.read().await;
    let tenant = store
        .tenants
        .iter()
        .find(|t| t.id == tenant_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Tenant tidak ditemukan".into()))?;

    let branches = store
        .branches
        .iter()
        .filter(|b| b.tenant_id == tenant_id)
        .cloned()
        .collect();

    Ok(Json(TenantOverviewResponse { tenant, branches }))
}

/// Public cafe & branches endpoint for Landing Page (`/`)
pub async fn get_public_cafe_branches(
    Path(cafe_slug): Path<String>,
    State(state): State<AppState>,
) -> AppResult<Json<TenantOverviewResponse>> {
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
        .cloned()
        .ok_or_else(|| AppError::NotFound(format!("Kafe '{}' tidak ditemukan", cafe_slug)))?;

    let all_branches: Vec<Branch> = store
        .branches
        .iter()
        .filter(|b| b.tenant_id == tenant.id)
        .cloned()
        .collect();

    let branches = if tenant.multi_branch_enabled {
        all_branches
    } else {
        let primary = tenant
            .primary_branch_id
            .and_then(|pid| all_branches.iter().find(|b| b.id == pid).cloned())
            .or_else(|| all_branches.first().cloned());
        primary.into_iter().collect()
    };

    Ok(Json(TenantOverviewResponse { tenant, branches }))
}

/// GET /admin/settings — System settings (Tenant, Payment Gateway QRIS, Branches)
pub async fn get_admin_settings(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<AdminSettingsResponse>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let store = state.store.read().await;
    let tenant = store
        .tenants
        .iter()
        .find(|t| t.id == tenant_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Tenant tidak ditemukan".into()))?;

    let payment_gateway = store
        .payment_settings
        .iter()
        .find(|p| p.tenant_id == tenant_id)
        .cloned()
        .unwrap_or(PaymentGatewaySettings {
            tenant_id,
            provider: "midtrans".into(),
            merchant_id: "G1026-DEMO".into(),
            api_key_masked: "SB-Mid-server-••••••••0000".into(),
            webhook_secret_configured: true,
            environment: "sandbox".into(),
            merchant_tier: tenant.merchant_tier.clone(),
            qris_enabled: true,
            cash_enabled: true,
        });

    let branches = store
        .branches
        .iter()
        .filter(|b| b.tenant_id == tenant_id)
        .cloned()
        .collect();

    Ok(Json(AdminSettingsResponse {
        tenant,
        payment_gateway,
        branches,
        network_security: store.network_security.clone(),
    }))
}

/// PATCH /admin/settings/payment-gateway — Configure Midtrans / Xendit / DOKU & BI MDR Tier
pub async fn update_payment_gateway(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<UpdatePaymentGatewayRequest>,
) -> AppResult<Json<PaymentGatewaySettings>> {
    ensure_roles(&claims, &[RoleCode::Owner])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let mut store = state.store.write().await;

    if let Some(t) = store.tenants.iter_mut().find(|t| t.id == tenant_id) {
        t.merchant_tier = payload.merchant_tier.clone();
    }

    let masked_key = payload
        .api_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|raw| {
            let suffix: String = raw
                .chars()
                .rev()
                .take(4)
                .collect::<String>()
                .chars()
                .rev()
                .collect();
            format!("••••••••{}", suffix)
        });

    let updated = if let Some(pg) = store
        .payment_settings
        .iter_mut()
        .find(|p| p.tenant_id == tenant_id)
    {
        pg.provider = payload.provider.clone();
        pg.merchant_id = payload.merchant_id.trim().to_string();
        if let Some(mk) = masked_key {
            pg.api_key_masked = mk;
        }
        pg.environment = payload.environment.clone();
        pg.merchant_tier = payload.merchant_tier.clone();
        pg.qris_enabled = payload.qris_enabled;
        pg.cash_enabled = payload.cash_enabled;
        pg.clone()
    } else {
        let created = PaymentGatewaySettings {
            tenant_id,
            provider: payload.provider.clone(),
            merchant_id: payload.merchant_id.trim().to_string(),
            api_key_masked: masked_key.unwrap_or_else(|| "••••••••0000".into()),
            webhook_secret_configured: true,
            environment: payload.environment.clone(),
            merchant_tier: payload.merchant_tier.clone(),
            qris_enabled: payload.qris_enabled,
            cash_enabled: payload.cash_enabled,
        };
        store.payment_settings.push(created.clone());
        created
    };

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "payment_gateway_updated".into(),
        entity_type: "payment_gateway".into(),
        entity_id: None,
        details: format!(
            "Payment gateway diatur ke {} ({}) • Merchant ID: {} • Tier: {:?}",
            updated.provider.to_uppercase(),
            updated.environment,
            updated.merchant_id,
            updated.merchant_tier
        ),
        created_at: Utc::now(),
    });

    Ok(Json(updated))
}

/// PATCH /admin/branches/{branch_id}/settings — Update PBJT, Service Charge, Hours & Policies
pub async fn update_branch_settings(
    claims: Claims,
    Path(branch_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpdateBranchSettingsRequest>,
) -> AppResult<Json<Branch>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let mut store = state.store.write().await;

    let idx = store
        .branches
        .iter()
        .position(|b| b.id == branch_id)
        .ok_or_else(|| AppError::NotFound("Cabang tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.branches[idx].tenant_id)?;

    if let Some(v) = payload.name {
        if !v.trim().is_empty() {
            store.branches[idx].name = v.trim().to_string();
        }
    }
    if let Some(v) = payload.opening_hours {
        store.branches[idx].opening_hours = v.trim().to_string();
    }
    if let Some(v) = payload.pbjt_rate_bps {
        store.branches[idx].pbjt_rate_bps = v.clamp(0, 2500);
    }
    if let Some(v) = payload.service_charge_bps {
        store.branches[idx].service_charge_bps = v.clamp(0, 2000);
    }
    if let Some(ref v) = payload.pbjt_borne_by {
        let norm = v.trim().to_lowercase();
        if norm == "customer" || norm == "cafe" {
            store.branches[idx].pbjt_borne_by = norm;
        }
    }
    if let Some(ref v) = payload.service_borne_by {
        let norm = v.trim().to_lowercase();
        if norm == "customer" || norm == "cafe" {
            store.branches[idx].service_borne_by = norm;
        }
    }
    if let Some(v) = payload.late_policy_minutes {
        store.branches[idx].late_policy_minutes = v.clamp(5, 120);
    }
    if let Some(v) = payload.dp_refund_policy {
        store.branches[idx].dp_refund_policy = v.trim().to_string();
    }
    if let Some(v) = payload.booking_fee_amount {
        store.branches[idx].booking_fee_amount = v.clamp(0, 10_000_000);
    }
    if let Some(ref v) = payload.booking_fee_mode {
        let norm = v.trim().to_lowercase();
        if norm == "deposit" || norm == "table_fee" {
            store.branches[idx].booking_fee_mode = norm;
        }
    }
    if let Some(v) = payload.is_open {
        store.branches[idx].is_open = v;
    }

    let updated = store.branches[idx].clone();
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id: updated.tenant_id,
        branch_id: Some(branch_id),
        actor_name: claims.full_name,
        action: "branch_settings_updated".into(),
        entity_type: "branch".into(),
        entity_id: Some(branch_id),
        details: format!(
            "Pengaturan cabang {} diperbarui: PBJT {:.1}% ({}), Service {:.1}% ({}), Status: {}",
            updated.name,
            updated.pbjt_rate_bps as f64 / 100.0,
            if updated.pbjt_borne_by == "cafe" { "Ditanggung Kafe" } else { "Ditanggung Pembeli" },
            updated.service_charge_bps as f64 / 100.0,
            if updated.service_borne_by == "cafe" { "Ditanggung Kafe" } else { "Ditanggung Pembeli" },
            if updated.is_open { "BUKA" } else { "TUTUP" }
        ),
        created_at: Utc::now(),
    });

    Ok(Json(updated))
}

/// PATCH /admin/settings/branch-mode — Switch cafe between Single Outlet (1 Cabang) & Multi-Branch mode
pub async fn update_branch_mode(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<UpdateBranchModeRequest>,
) -> AppResult<Json<Tenant>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let mut store = state.store.write().await;

    if let Some(pid) = payload.primary_branch_id {
        let belongs = store
            .branches
            .iter()
            .any(|b| b.id == pid && b.tenant_id == tenant_id);
        if !belongs {
            return Err(AppError::BadRequest(
                "Cabang utama yang dipilih tidak ditemukan pada kafe ini".into(),
            ));
        }
    }

    let idx = store
        .tenants
        .iter()
        .position(|t| t.id == tenant_id)
        .ok_or_else(|| AppError::NotFound("Tenant tidak ditemukan".into()))?;

    store.tenants[idx].multi_branch_enabled = payload.multi_branch_enabled;
    if payload.primary_branch_id.is_some() {
        store.tenants[idx].primary_branch_id = payload.primary_branch_id;
    } else if store.tenants[idx].primary_branch_id.is_none() {
        store.tenants[idx].primary_branch_id = store
            .branches
            .iter()
            .find(|b| b.tenant_id == tenant_id)
            .map(|b| b.id);
    }

    let updated = store.tenants[idx].clone();
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: updated.primary_branch_id,
        actor_name: claims.full_name,
        action: "branch_mode_updated".into(),
        entity_type: "tenant".into(),
        entity_id: Some(tenant_id),
        details: format!(
            "Mode operasional diubah menjadi {}",
            if updated.multi_branch_enabled {
                "Multi-Cabang"
            } else {
                "1 Cabang (Single Outlet)"
            }
        ),
        created_at: Utc::now(),
    });

    Ok(Json(updated))
}

/// PATCH /admin/settings/network-security — Lock POS & KDS to Local Cafe LAN/Wi-Fi only (Owner only)
pub async fn update_network_security(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<UpdateNetworkSecurityRequest>,
) -> AppResult<Json<NetworkSecurityConfig>> {
    ensure_roles(&claims, &[RoleCode::Owner])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let cleaned_ips: Vec<String> = payload
        .allowed_staff_ips
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let mut store = state.store.write().await;
    store.network_security.tenant_id = tenant_id;
    store.network_security.local_only_pos_kds = payload.local_only_pos_kds;
    store.network_security.block_dashboard_from_public = payload.block_dashboard_from_public;
    store.network_security.allowed_staff_ips = cleaned_ips;

    let updated = store.network_security.clone();
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "network_security_updated".into(),
        entity_type: "security".into(),
        entity_id: None,
        details: format!(
            "Kunci Jaringan Lokal POS/KDS: {} • Blokir Dashboard Publik: {} • IP Whitelist: {}",
            if updated.local_only_pos_kds { "AKTIF" } else { "NONAKTIF" },
            if updated.block_dashboard_from_public { "AKTIF" } else { "NONAKTIF" },
            updated.allowed_staff_ips.len()
        ),
        created_at: Utc::now(),
    });

    Ok(Json(updated))
}

/// PATCH /admin/settings/appearance — Update global UI theme (5 themes) & Counter Display TV slide speed/density
pub async fn update_appearance_settings(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<UpdateAppearanceRequest>,
) -> AppResult<Json<Tenant>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    const VALID_THEMES: [&str; 5] = [
        "japandi",
        "dark_roastery",
        "warm_terracotta",
        "vibrant_matcha",
        "heritage_bistro",
    ];

    let mut store = state.store.write().await;
    let idx = store
        .tenants
        .iter()
        .position(|t| t.id == tenant_id)
        .ok_or_else(|| AppError::NotFound("Tenant tidak ditemukan".into()))?;

    if let Some(ref cafe_name) = payload.name {
        let trimmed = cafe_name.trim();
        if !trimmed.is_empty() {
            store.tenants[idx].name = trimmed.to_string();
            if let Some(lc) = store
                .landing_configs
                .iter_mut()
                .find(|c| c.tenant_id == tenant_id)
            {
                lc.brand_name = trimmed.to_string();
            }
            if let Some(rc) = store
                .receipt_configs
                .iter_mut()
                .find(|c| c.tenant_id == tenant_id)
            {
                rc.store_name = trimmed.to_uppercase();
            }
        }
    }

    if let Some(ref tagline) = payload.tagline {
        store.tenants[idx].tagline = tagline.trim().to_string();
    }

    if let Some(ref logo) = payload.logo_url {
        let clean_logo = logo.trim().to_string();
        store.tenants[idx].logo_url = clean_logo.clone();
        if let Some(lc) = store
            .landing_configs
            .iter_mut()
            .find(|c| c.tenant_id == tenant_id)
        {
            lc.logo_url = clean_logo.clone();
        }
        if let Some(rc) = store
            .receipt_configs
            .iter_mut()
            .find(|c| c.tenant_id == tenant_id)
        {
            rc.logo_url = clean_logo.clone();
            rc.show_logo = !clean_logo.is_empty();
        }
    }

    if let Some(ref tid) = payload.theme_id {
        let norm = tid.trim().to_lowercase();
        if !VALID_THEMES.contains(&norm.as_str()) {
            return Err(AppError::BadRequest(format!(
                "Tema '{}' tidak dikenali. Pilih salah satu dari 5 tema resmi.",
                tid
            )));
        }
        store.tenants[idx].theme_id = norm;
    }

    if let Some(sec) = payload.display_slide_seconds {
        store.tenants[idx].display_slide_seconds = sec.clamp(3, 30);
    }

    if let Some(per_page) = payload.display_items_per_page {
        store.tenants[idx].display_items_per_page = if per_page <= 4 { 4 } else { 6 };
    }

    if let Some(ref mode) = payload.display_mode {
        let norm = mode.trim().to_lowercase();
        if matches!(
            norm.as_str(),
            "menu_only" | "video_and_menu" | "video_fullscreen"
        ) {
            store.tenants[idx].display_mode = norm;
        }
    }

    if let Some(muted) = payload.display_video_muted {
        store.tenants[idx].display_video_muted = muted;
    }

    if let Some(videos) = payload.display_videos {
        let sanitized: Vec<DisplayVideoItem> = videos
            .into_iter()
            .filter(|v| !v.video_url.trim().is_empty())
            .take(12)
            .map(|mut v| {
                if v.id.trim().is_empty() {
                    v.id = Uuid::new_v4().to_string();
                }
                v.title = v.title.trim().to_string();
                v.subtitle = v.subtitle.trim().to_string();
                v.video_url = v.video_url.trim().to_string();
                v.price_label = v.price_label.trim().to_string();
                v.badge_text = if v.badge_text.trim().is_empty() {
                    "VIDEO PRODUK".into()
                } else {
                    v.badge_text.trim().to_string()
                };
                v
            })
            .collect();
        store.tenants[idx].display_videos = sanitized;
    }

    let updated = store.tenants[idx].clone();
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "appearance_updated".into(),
        entity_type: "tenant".into(),
        entity_id: Some(tenant_id),
        details: format!(
            "Tema & Display diperbarui: Tema '{}' • Mode '{}' ({} video) • Slide {} dtk",
            updated.theme_id,
            updated.display_mode,
            updated.display_videos.len(),
            updated.display_slide_seconds
        ),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "appearance".into(),
            },
        )
        .await;

    Ok(Json(updated))
}

/// PATCH /admin/settings/modules — Toggle CMS modules ON/OFF per cafe (Starter vs Full CMS)
pub async fn update_enabled_modules(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<EnabledModules>,
) -> AppResult<Json<Tenant>> {
    ensure_roles(&claims, &[RoleCode::Owner])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let mut store = state.store.write().await;
    let idx = store
        .tenants
        .iter()
        .position(|t| t.id == tenant_id)
        .ok_or_else(|| AppError::NotFound("Tenant tidak ditemukan".into()))?;

    store.tenants[idx].enabled_modules = payload.clone();
    let updated = store.tenants[idx].clone();

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "modules_updated".into(),
        entity_type: "tenant".into(),
        entity_id: Some(tenant_id),
        details: format!(
            "Modul CMS diperbarui: HR={} • Fasilitas={} • ResepBOM={} • Event={} • TV={} • Booking={}",
            payload.hr_payroll,
            payload.facilities,
            payload.recipes_bom,
            payload.events,
            payload.display_tv,
            payload.online_booking
        ),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "appearance".into(),
            },
        )
        .await;

    Ok(Json(updated))
}
