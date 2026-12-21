pub mod config;
pub mod error;
pub mod models;
pub mod modules;
pub mod state;

use std::net::{IpAddr, SocketAddr};

use axum::{
    extract::{ConnectInfo, Request, State},
    http::{header, HeaderValue, Method, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
    Json, Router,
};
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::trace::TraceLayer;

use crate::modules::{
    auth, booking, hr, landing, menu, order, payment, promo, report, stock, table_session, tenant,
    ws,
};
use crate::state::AppState;

fn is_private_or_local_ip(ip_str: &str, allowed_extra: &[String]) -> bool {
    let trimmed = ip_str.trim();
    if trimmed.is_empty() || trimmed == "localhost" {
        return true;
    }
    if allowed_extra.iter().any(|rule| {
        let r = rule.trim();
        !r.is_empty() && (trimmed == r || (r.ends_with('.') && trimmed.starts_with(r)))
    }) {
        return true;
    }
    match trimmed.parse::<IpAddr>() {
        Ok(IpAddr::V4(v4)) => {
            let o = v4.octets();
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                // Carrier-grade NAT / Tailscale VPN 100.64.0.0/10
                || (o[0] == 100 && (o[1] & 0b1100_0000) == 64)
        }
        Ok(IpAddr::V6(v6)) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return is_private_or_local_ip(&v4.to_string(), allowed_extra);
            }
            v6.is_loopback()
                || (v6.segments()[0] & 0xfe00) == 0xfc00 // Unique local fc00::/7
                || (v6.segments()[0] & 0xffc0) == 0xfe80 // Link-local fe80::/10
        }
        Err(_) => false,
    }
}

fn extract_client_ip(req: &Request) -> String {
    // Only trust proxy headers (CF-Connecting-IP / X-Forwarded-For / X-Real-IP) when the direct TCP
    // peer is a local/private reverse proxy (or test harness without ConnectInfo). Public peers cannot spoof IP!
    let peer_ip = req
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|ConnectInfo(addr)| addr.ip());

    let peer_is_trusted_proxy = match peer_ip {
        None => true, // Tower oneshot in tests
        Some(IpAddr::V4(v4)) => v4.is_loopback() || v4.is_private() || v4.is_link_local(),
        Some(IpAddr::V6(v6)) => v6.is_loopback(),
    };

    if peer_is_trusted_proxy {
        if let Some(cf_ip) = req
            .headers()
            .get("cf-connecting-ip")
            .and_then(|v| v.to_str().ok())
        {
            let trimmed = cf_ip.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
        if let Some(xff) = req
            .headers()
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
        {
            if let Some(first) = xff.split(',').next() {
                let trimmed = first.trim();
                if !trimmed.is_empty() {
                    return trimmed.to_string();
                }
            }
        }
        if let Some(real_ip) = req.headers().get("x-real-ip").and_then(|v| v.to_str().ok()) {
            let trimmed = real_ip.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }

    if let Some(ip) = peer_ip {
        return ip.to_string();
    }
    "127.0.0.1".to_string()
}

fn is_pos_or_kds_path(path: &str) -> bool {
    path.starts_with("/pos/")
        || path == "/payments/cash"
        // Match staff GET /branches/{id}/orders specifically, NEVER public customer POST /orders!
        || (path.starts_with("/branches/") && path.ends_with("/orders"))
        || (path.starts_with("/orders/") && (path.ends_with("/status") || path.ends_with("/void")))
        || path.contains("/shifts/")
        || (path.starts_with("/table-sessions") && !path.ends_with("/call-waiter"))
        || path.ends_with("/active-bill")
        || path.ends_with("/mark-clean")
}

async fn local_network_guard_middleware(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    let path = req.uri().path().to_string();
    let is_pos_kds = is_pos_or_kds_path(&path);
    let is_dashboard_admin = path.starts_with("/admin/") || path.starts_with("/dashboard/");

    if is_pos_kds || is_dashboard_admin {
        let provided_dev_token = req
            .headers()
            .get("x-device-token")
            .and_then(|v| v.to_str().ok())
            .map(str::trim)
            .unwrap_or("")
            .to_string();

        let (sec, has_valid_device) = {
            let store = state.store.read().await;
            let valid_dev = !provided_dev_token.is_empty()
                && store.authorized_devices.iter().any(|d| {
                    d.is_active && auth::verify_secret(&provided_dev_token, &d.token_hash)
                });
            (store.network_security.clone(), valid_dev)
        };

        // 1. Authorized Cafe Device Lock (works on Cloud Hosting + Dynamic ISP IP!)
        if is_pos_kds && sec.device_lock_enabled && !has_valid_device {
            return (
                StatusCode::FORBIDDEN,
                Json(serde_json::json!({
                    "error": {
                        "code": "DEVICE_NOT_AUTHORIZED",
                        "message": "Perangkat ini belum didaftarkan oleh Owner/Manajer untuk mengakses Kasir POS atau Layar Dapur (KDS). Masukkan Kode Pairing 1× pakai terlebih dahulu."
                    }
                })),
            )
                .into_response();
        }

        // 2. Local Network Guard (automatically bypassed for paired Authorized Cafe Devices on POS/KDS!)
        let should_enforce_ip = (is_pos_kds && sec.local_only_pos_kds && !has_valid_device)
            || (is_dashboard_admin && sec.block_dashboard_from_public);

        if should_enforce_ip {
            let client_ip = extract_client_ip(&req);
            if !is_private_or_local_ip(&client_ip, &sec.allowed_staff_ips) {
                return (
                    StatusCode::FORBIDDEN,
                    Json(serde_json::json!({
                        "error": {
                            "code": "LOCAL_NETWORK_ONLY",
                            "message": format!(
                                "Akses Kasir POS / Layar Dapur (KDS) dikunci khusus jaringan lokal kafe atau perangkat terdaftar! IP publik Anda ({}) ditolak demi keamanan.",
                                client_ip
                            )
                        }
                    })),
                )
                    .into_response();
            }
        }
    }

    next.run(req).await
}

async fn security_headers_middleware(req: Request, next: Next) -> Response {
    let is_sensitive = req.uri().path().starts_with("/auth")
        || req.uri().path().starts_with("/admin")
        || req.uri().path().starts_with("/dashboard");
    let mut res = next.run(req).await;
    let headers = res.headers_mut();
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    headers.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    headers.insert(
        header::HeaderName::from_static("permissions-policy"),
        HeaderValue::from_static("camera=(self), microphone=(), geolocation=(self)"),
    );
    if is_sensitive {
        headers.insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("no-store, no-cache, must-revalidate"),
        );
    }
    res
}

fn is_allowed_cors_origin(origin_str: &str, configured_origins: &[String]) -> bool {
    let trimmed = origin_str.trim().trim_end_matches('/');
    if configured_origins
        .iter()
        .any(|o| o.trim().trim_end_matches('/').eq_ignore_ascii_case(trimmed))
    {
        return true;
    }

    // Automatically allow private LAN & loopback browser origins (e.g. http://192.168.x.x:3000,
    // http://10.x.x.x:3000, http://localhost:3000) for local Wi-Fi POS/KDS/Tablet/HP access,
    // while strictly blocking untrusted public internet origins.
    let rest = if let Some(r) = trimmed.strip_prefix("http://") {
        r
    } else if let Some(r) = trimmed.strip_prefix("https://") {
        r
    } else {
        return false;
    };

    // Strip path if any, then extract host (handling IPv6 [::1]:3000 or IPv4 192.168.1.5:3000)
    let authority = rest.split('/').next().unwrap_or("");
    let host = if let Some(bracketed) = authority.strip_prefix('[') {
        bracketed.split(']').next().unwrap_or("")
    } else {
        authority.split(':').next().unwrap_or("")
    };

    is_private_or_local_ip(host, &[])
}

pub fn build_router(state: AppState) -> Router {
    let configured_origins = state.config.allowed_origins.clone();

    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::predicate(move |origin: &HeaderValue, _parts| {
            origin
                .to_str()
                .map(|s| is_allowed_cors_origin(s, &configured_origins))
                .unwrap_or(false)
        }))
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::PUT,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            header::ACCEPT,
            header::HeaderName::from_static("x-signature"),
            header::HeaderName::from_static("x-device-token"),
        ])
        .expose_headers([header::CONTENT_TYPE]);

    Router::new()
        .route("/health", get(health_check))
        // First-Time New Coffee Shop Setup Wizard (locks permanently after first Owner is created)
        .route("/setup/status", get(auth::get_setup_status))
        .route("/setup/bootstrap-owner", post(auth::bootstrap_first_owner))
        // Auth & Account Security
        .route("/auth/login", post(auth::login))
        .route("/auth/change-credentials", post(auth::change_credentials))
        // Admin User & Staff Management
        .route(
            "/admin/users",
            get(auth::list_admin_users).post(auth::create_admin_user),
        )
        .route(
            "/admin/users/{user_id}",
            patch(auth::update_admin_user).delete(auth::delete_admin_user),
        )
        // Authorized Cafe Device Pairing & Lock (POS/KDS works securely on Cloud + Dynamic IP!)
        .route("/admin/devices", get(auth::list_admin_devices))
        .route(
            "/admin/devices/pairing-code",
            post(auth::create_device_pairing_code),
        )
        .route(
            "/admin/devices/policy",
            patch(auth::update_device_lock_policy),
        )
        .route(
            "/admin/devices/{device_id}",
            axum::routing::delete(auth::revoke_admin_device),
        )
        .route("/devices/pair", post(auth::pair_cafe_device))
        .route("/devices/verify", get(auth::verify_cafe_device))
        // Tenant & Public Website
        .route("/tenants/me", get(tenant::get_my_tenant))
        .route(
            "/public/{cafe_slug}/landing",
            get(landing::get_public_landing),
        )
        .route(
            "/public/{cafe_slug}/events",
            get(landing::get_public_events),
        )
        .route(
            "/public/{cafe_slug}/facilities",
            get(landing::get_public_facilities),
        )
        .route(
            "/public/{cafe_slug}/receipt-config",
            get(landing::get_public_receipt_config),
        )
        .route(
            "/public/{cafe_slug}/branches",
            get(tenant::get_public_cafe_branches),
        )
        .route(
            "/public/bookings/lookup",
            get(booking::lookup_public_booking_map),
        )
        // Admin Landing Page CMS, Events, Receipt Template & Direct Image Uploads
        .route(
            "/admin/events",
            get(landing::list_admin_events).post(landing::create_admin_event),
        )
        .route(
            "/admin/events/{event_id}",
            patch(landing::update_admin_event).delete(landing::delete_admin_event),
        )
        .route(
            "/admin/facilities",
            get(landing::list_admin_facilities).post(landing::create_admin_facility),
        )
        .route(
            "/admin/facilities/{facility_id}",
            patch(landing::update_admin_facility).delete(landing::delete_admin_facility),
        )
        .route(
            "/admin/landing",
            get(landing::get_admin_landing).patch(landing::update_admin_landing),
        )
        .route(
            "/admin/receipt-config",
            get(landing::get_admin_receipt_config).patch(landing::update_admin_receipt_config),
        )
        .route("/admin/printers", get(landing::list_system_printers))
        .route("/pos/print-receipt", post(landing::print_receipt_direct))
        .route(
            "/admin/upload-image",
            post(landing::upload_admin_image)
                .layer(axum::extract::DefaultBodyLimit::max(12 * 1024 * 1024)),
        )
        .route(
            "/admin/upload-video",
            post(landing::upload_admin_video)
                .layer(axum::extract::DefaultBodyLimit::max(64 * 1024 * 1024)),
        )
        .route("/uploads/{filename}", get(landing::serve_uploaded_image))
        .route(
            "/public/{cafe_slug}/{branch_slug}/menu",
            get(menu::get_public_branch_menu),
        )
        .route(
            "/public/{cafe_slug}/{branch_slug}/tables/{table_code}",
            get(table_session::get_public_table_session),
        )
        // Menu management (Admin & Kitchen)
        .route("/admin/menus", get(menu::list_admin_menus).post(menu::create_menu))
        .route(
            "/admin/menus/{menu_id}",
            patch(menu::update_menu).delete(menu::delete_menu),
        )
        .route(
            "/admin/menus/{menu_id}/recipe",
            axum::routing::put(menu::update_menu_recipe),
        )
        .route(
            "/menus/{menu_id}/availability",
            patch(menu::update_menu_availability),
        )
        // Admin System Settings (Payment Gateway QRIS, Single/Multi-Branch Mode, Branch PBJT/Service, Promos)
        .route("/admin/settings", get(tenant::get_admin_settings))
        .route(
            "/admin/settings/branch-mode",
            patch(tenant::update_branch_mode),
        )
        .route(
            "/admin/settings/network-security",
            patch(tenant::update_network_security),
        )
        .route(
            "/admin/settings/appearance",
            patch(tenant::update_appearance_settings),
        )
        .route(
            "/admin/settings/modules",
            patch(tenant::update_enabled_modules),
        )
        .route(
            "/admin/settings/payment-gateway",
            patch(tenant::update_payment_gateway),
        )
        .route(
            "/admin/branches/{branch_id}/settings",
            patch(tenant::update_branch_settings),
        )
        .route(
            "/admin/promos",
            get(promo::list_admin_promos).post(promo::create_promo),
        )
        .route("/admin/promos/{promo_id}/toggle", patch(promo::toggle_promo))
        // Table & Sessions + Visual Floor Plan Layout CRUD
        .route(
            "/branches/{branch_id}/tables",
            get(table_session::list_branch_tables),
        )
        .route(
            "/branches/{branch_id}/floor-layout",
            get(table_session::get_branch_floor_layout),
        )
        .route(
            "/admin/branches/{branch_id}/floor-layout",
            axum::routing::put(table_session::save_branch_floor_layout),
        )
        .route(
            "/admin/branches/{branch_id}/tables",
            post(table_session::create_branch_table),
        )
        .route(
            "/admin/branches/{branch_id}/tables/{table_id}",
            patch(table_session::update_branch_table).delete(table_session::delete_branch_table),
        )
        .route(
            "/branches/{branch_id}/tables/{table_id}/active-bill",
            get(table_session::get_table_active_bill),
        )
        .route(
            "/branches/{branch_id}/tables/{table_id}/mark-clean",
            post(table_session::mark_table_clean),
        )
        .route("/table-sessions", post(table_session::open_table_session))
        .route(
            "/table-sessions/{session_id}/call-waiter",
            post(table_session::call_waiter),
        )
        .route(
            "/table-sessions/{session_id}/settle",
            post(table_session::settle_table_session),
        )
        .route(
            "/table-sessions/{session_id}/close",
            post(table_session::close_table_session),
        )
        // Bookings & Anti-Overlap
        .route(
            "/branches/{branch_id}/bookings",
            get(booking::list_branch_bookings),
        )
        .route("/bookings", post(booking::create_booking))
        .route("/bookings/{booking_id}/check-in", post(booking::checkin_booking))
        .route("/bookings/{booking_id}/cancel", post(booking::cancel_booking))
        // Orders & KDS
        .route("/branches/{branch_id}/orders", get(order::list_branch_orders))
        .route("/orders", post(order::create_order))
        .route("/orders/{order_id}/status", patch(order::update_order_status))
        .route("/orders/{order_id}/void", post(order::void_order))
        // Payments (QRIS Dinamis, Cash, Verified Webhook)
        .route("/payments/qris", post(payment::create_qris_payment))
        .route("/payments/cash", post(payment::create_cash_payment))
        .route("/payments/qris/simulate-paid", post(payment::simulate_qris_paid))
        .route("/webhooks/payment", post(payment::handle_payment_webhook))
        // Promos, Inventory & Shifts
        .route("/branches/{branch_id}/promos", get(promo::list_branch_promos))
        .route(
            "/branches/{branch_id}/inventory",
            get(stock::get_branch_inventory),
        )
        .route(
            "/branches/{branch_id}/ingredients",
            post(stock::create_ingredient),
        )
        .route(
            "/branches/{branch_id}/ingredients/{ingredient_id}",
            patch(stock::update_ingredient),
        )
        .route(
            "/branches/{branch_id}/stock-movements",
            post(stock::record_stock_movement),
        )
        .route(
            "/branches/{branch_id}/shifts/current",
            get(stock::get_current_shift),
        )
        .route(
            "/branches/{branch_id}/shifts/close",
            post(stock::close_current_shift),
        )
        // Owner Multi-Branch Dashboard, Expenses & Executive 100% Real P&L Reports (CMS)
        .route("/dashboard/summary", get(report::get_dashboard_summary))
        .route("/admin/reports", get(report::get_admin_reports))
        .route(
            "/admin/expenses",
            get(report::list_admin_expenses).post(report::create_admin_expense),
        )
        .route(
            "/admin/expenses/{exp_id}",
            axum::routing::delete(report::delete_admin_expense),
        )
        // Employee Self-Service Portal (Free access via Employee Code + PIN + GPS + Face Detection)
        .route("/attendance/config", get(hr::get_attendance_config))
        .route("/attendance/my-portal", post(hr::get_employee_my_portal))
        .route(
            "/attendance/clock-in",
            post(hr::employee_clock_in)
                .layer(axum::extract::DefaultBodyLimit::max(6 * 1024 * 1024)),
        )
        .route(
            "/attendance/clock-out",
            post(hr::employee_clock_out)
                .layer(axum::extract::DefaultBodyLimit::max(6 * 1024 * 1024)),
        )
        // Admin HR: Employees, Attendance GPS/Face Settings, Manual Attendance & Payroll/Slip Gaji
        .route(
            "/admin/employees",
            get(hr::list_admin_employees).post(hr::create_admin_employee),
        )
        .route(
            "/admin/employees/{emp_id}",
            patch(hr::update_admin_employee).delete(hr::delete_admin_employee),
        )
        .route(
            "/admin/attendance/settings",
            get(hr::get_admin_attendance_settings).patch(hr::update_admin_attendance_settings),
        )
        .route("/admin/attendance", get(hr::list_admin_attendance))
        .route("/admin/attendance/manual", post(hr::record_manual_attendance))
        .route("/admin/payroll", get(hr::get_admin_payroll))
        .route("/admin/payroll/generate", post(hr::generate_admin_payroll))
        .route(
            "/admin/payroll/items/{item_id}",
            patch(hr::update_admin_payroll_item),
        )
        .route(
            "/admin/payroll/{run_id}/status",
            post(hr::update_admin_payroll_status),
        )
        // WebSocket real-time per branch
        .route("/ws/branches/{branch_id}", get(ws::branch_ws_handler))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            local_network_guard_middleware,
        ))
        .layer(middleware::from_fn(security_headers_middleware))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

async fn health_check() -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "status": "ok",
        "service": "mycaffe-backend",
        "architecture": "rust-axum-modular-monolith"
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::Body,
        http::{Request, StatusCode},
    };
    use chrono::{Duration, Utc};
    use http_body_util::BodyExt;
    use serde_json::{json, Value};
    use tower::ServiceExt;

    use crate::config::Config;
    use crate::models::MerchantTier;
    use crate::modules::payment::{compute_qris_mdr, sign_webhook_payload};
    use crate::state::{BRANCH_KEMANG, TENANT_KOPI_BOTANI, TENANT_SENJA};

    fn test_app() -> (Router, AppState) {
        let state = AppState::new(Config::for_tests(), None);
        let router = build_router(state.clone());
        (router, state)
    }

    async fn read_json(res: axum::response::Response) -> Value {
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        serde_json::from_slice(&bytes).unwrap()
    }

    #[tokio::test]
    async fn test_multi_tenant_isolation_between_cafes() {
        let (app, _) = test_app();

        // Login as Tenant 1 (Kopi Botani)
        let login_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/auth/login")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({"email": "owner@kopibotani.id", "password": "password123"})
                            .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(login_res.status(), StatusCode::OK);
        let token1 = read_json(login_res).await["access_token"]
            .as_str()
            .unwrap()
            .to_string();

        // Login as Tenant 2 (Senja Roastery)
        let login_res2 = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/auth/login")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({"email": "owner@senjaroastery.id", "password": "password123"})
                            .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(login_res2.status(), StatusCode::OK);
        let token2 = read_json(login_res2).await["access_token"]
            .as_str()
            .unwrap()
            .to_string();

        // Tenant 1 sees only Kopi Botani & its 3 branches
        let me1 = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/tenants/me")
                    .header("authorization", format!("Bearer {}", token1))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let body1 = read_json(me1).await;
        assert_eq!(body1["tenant"]["id"], TENANT_KOPI_BOTANI.to_string());
        assert_eq!(body1["branches"].as_array().unwrap().len(), 3);

        // Tenant 2 sees only Senja Roastery & its 1 branch (zero leakage!)
        let me2 = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/tenants/me")
                    .header("authorization", format!("Bearer {}", token2))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let body2 = read_json(me2).await;
        assert_eq!(body2["tenant"]["id"], TENANT_SENJA.to_string());
        assert_eq!(body2["branches"].as_array().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn test_table_qr_pin_security_and_stock_deduction() {
        let (app, state) = test_app();

        // Grab active Meja 12 session and Kopi Susu Warga (PND-SIG-01, Rp25.000)
        let (session_id, menu_id, initial_coffee_stock) = {
            let store = state.store.read().await;
            let sess = store
                .table_sessions
                .iter()
                .find(|s| s.table_code == "M12")
                .unwrap();
            let menu = store.menus.iter().find(|m| m.sku == "PND-SIG-01").unwrap();
            let ing = store
                .ingredients
                .iter()
                .find(|i| i.name.contains("Arabika Gayo"))
                .unwrap();
            (sess.id, menu.id, ing.current_stock)
        };

        // 1. Order with WRONG PIN must be rejected (403 Forbidden)
        let bad_pin_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/orders")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "order_type": "dine_in",
                            "table_session_id": session_id,
                            "session_pin": "0000",
                            "items": [{"menu_id": menu_id, "quantity": 2}]
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_pin_res.status(), StatusCode::FORBIDDEN);

        // 2. Order with VALID PIN ("4821") and Promo BOTANI15 succeeds & deducts recipe stock (2 * 18g = 36g)
        let ok_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/orders")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "order_type": "dine_in",
                            "table_session_id": session_id,
                            "session_pin": "4821",
                            "promo_code": "BOTANI15",
                            "items": [{"menu_id": menu_id, "quantity": 2}]
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ok_res.status(), StatusCode::OK);
        let order_body = read_json(ok_res).await;
        assert_eq!(order_body["subtotal"], 50000);
        assert_eq!(order_body["discount_amount"], 7500); // 15% of 50.000

        let after_stock = {
            let store = state.store.read().await;
            store
                .ingredients
                .iter()
                .find(|i| i.name.contains("Arabika Gayo"))
                .unwrap()
                .current_stock
        };
        assert_eq!(after_stock, initial_coffee_stock - 36.0);
    }

    #[tokio::test]
    async fn test_booking_overlap_rejected() {
        let (app, state) = test_app();
        let table_id = {
            let store = state.store.read().await;
            store.tables.iter().find(|t| t.code == "M01").unwrap().id
        };
        let slot = Utc::now() + Duration::hours(5);

        let payload = json!({
            "branch_id": BRANCH_KEMANG,
            "table_id": table_id,
            "customer_name": "Budi",
            "customer_phone": "081200001111",
            "guest_count": 2,
            "start_time": slot,
            "duration_minutes": 120
        });

        let first = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/bookings")
                    .header("content-type", "application/json")
                    .body(Body::from(payload.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(first.status(), StatusCode::OK);

        // Second overlapping booking on same table must return 409 Conflict
        let second = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/bookings")
                    .header("content-type", "application/json")
                    .body(Body::from(payload.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(second.status(), StatusCode::CONFLICT);
    }

    #[tokio::test]
    async fn test_qris_mdr_rules_and_verified_idempotent_webhook() {
        // Bank Indonesia Oct 1, 2026 MDR verification
        assert_eq!(compute_qris_mdr(&MerchantTier::Micro, 500_000), 0);
        assert_eq!(compute_qris_mdr(&MerchantTier::Micro, 600_000), 1_800); // 0.3%
        assert_eq!(compute_qris_mdr(&MerchantTier::SmallMediumLarge, 100_000), 0);
        assert_eq!(
            compute_qris_mdr(&MerchantTier::SmallMediumLarge, 200_000),
            1_400
        ); // 0.7%

        let (app, state) = test_app();
        let order_id = state.store.read().await.orders[0].id;

        // Create dynamic QRIS
        let qris_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/payments/qris")
                    .header("content-type", "application/json")
                    .body(Body::from(json!({"order_id": order_id}).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(qris_res.status(), StatusCode::OK);
        let qris_json = read_json(qris_res).await;
        let ext_ref = qris_json["external_ref"].as_str().unwrap().to_string();
        let amount = qris_json["amount"].as_i64().unwrap();

        let webhook_body = json!({
            "external_ref": ext_ref,
            "status": "paid",
            "amount": amount
        })
        .to_string();

        // Invalid signature rejected
        let bad_wh = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/webhooks/payment")
                    .header("content-type", "application/json")
                    .header("x-signature", "forged-signature")
                    .body(Body::from(webhook_body.clone()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_wh.status(), StatusCode::UNAUTHORIZED);

        // Valid HMAC-SHA256 signature succeeds
        let sig = sign_webhook_payload(&state.config.qris_webhook_secret, &webhook_body);
        let good_wh = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/webhooks/payment")
                    .header("content-type", "application/json")
                    .header("x-signature", sig.clone())
                    .body(Body::from(webhook_body.clone()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(good_wh.status(), StatusCode::OK);
        assert_eq!(read_json(good_wh).await["idempotent_duplicate"], false);

        // Duplicate webhook is ignored idempotently
        let dup_wh = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/webhooks/payment")
                    .header("content-type", "application/json")
                    .header("x-signature", sig)
                    .body(Body::from(webhook_body))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(dup_wh.status(), StatusCode::OK);
        assert_eq!(read_json(dup_wh).await["idempotent_duplicate"], true);
    }

    async fn login_as_owner(app: &Router) -> String {
        let login_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/auth/login")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({"email": "owner@kopibotani.id", "password": "password123"})
                            .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(login_res.status(), StatusCode::OK);
        read_json(login_res).await["access_token"]
            .as_str()
            .unwrap()
            .to_string()
    }

    #[tokio::test]
    async fn test_open_bill_add_order_and_combined_settle() {
        let (app, state) = test_app();
        let token = login_as_owner(&app).await;
        let auth_hdr = format!("Bearer {}", token);
        let (table_id, menu_id) = {
            let store = state.store.read().await;
            let tbl = store
                .tables
                .iter()
                .find(|t| t.branch_id == BRANCH_KEMANG && t.code == "M01")
                .unwrap()
                .id;
            let menu = store
                .menus
                .iter()
                .find(|m| m.tenant_id == TENANT_KOPI_BOTANI)
                .unwrap()
                .id;
            (tbl, menu)
        };

        // 1. Open active session on available table M01
        let open_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/table-sessions")
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "table_id": table_id,
                            "guest_count": 2
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(open_res.status(), StatusCode::OK);
        let sess_json = read_json(open_res).await;
        let session_id = sess_json["id"].as_str().unwrap().to_string();

        // 2. Send Order #1 & Order #2 (Tambah Order) to Open Bill
        for qty in [1, 2] {
            let ord_res = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/orders")
                        .header("authorization", &auth_hdr)
                        .header("content-type", "application/json")
                        .body(Body::from(
                            json!({
                                "branch_id": BRANCH_KEMANG,
                                "order_type": "dine_in",
                                "table_session_id": session_id,
                                "table_label": "Joglo 01",
                                "from_pos": true,
                                "items": [{ "menu_id": menu_id, "quantity": qty }]
                            })
                            .to_string(),
                        ))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(ord_res.status(), StatusCode::OK);
        }

        // 3. Inspect active bill -> should have 2 unpaid orders
        let bill_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/tables/{}/active-bill", BRANCH_KEMANG, table_id))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bill_res.status(), StatusCode::OK);
        let bill_json = read_json(bill_res).await;
        assert_eq!(bill_json["unpaid_orders_count"], 2);
        let unpaid_total = bill_json["unpaid_total"].as_i64().unwrap();
        assert!(unpaid_total > 0);

        // 4. Settle combined bill with Cash & auto-close table
        let settle_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/table-sessions/{}/settle", session_id))
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "method": "cash",
                            "cash_received": unpaid_total + 10000,
                            "close_table": true
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(settle_res.status(), StatusCode::OK);
        let settle_json = read_json(settle_res).await;
        assert_eq!(settle_json["table_closed"], true);
        assert_eq!(settle_json["change_amount"], 10000);
        assert_eq!(settle_json["settled_order_ids"].as_array().unwrap().len(), 2);

        // 5. Verify table is now back to Available and has no active session
        let after_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/tables/{}/active-bill", BRANCH_KEMANG, table_id))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(after_res.status(), StatusCode::OK);
        let after_json = read_json(after_res).await;
        assert_eq!(after_json["table"]["status"], "available");
        assert!(after_json["active_session"].is_null());
    }

    #[tokio::test]
    async fn test_manager_pin_guard_dp_credit_and_cleaning_flow() {
        let (app, state) = test_app();
        let token = login_as_owner(&app).await;
        let auth_hdr = format!("Bearer {}", token);
        let (table_id, menu_id) = {
            let store = state.store.read().await;
            let tbl = store
                .tables
                .iter()
                .find(|t| t.branch_id == BRANCH_KEMANG && t.code == "M05")
                .unwrap()
                .id;
            let menu = store
                .menus
                .iter()
                .find(|m| m.tenant_id == TENANT_KOPI_BOTANI && m.base_price >= 50000)
                .unwrap()
                .id;
            (tbl, menu)
        };

        // 1. Create booking with Rp25.000 DP & Check-In -> DP credit attached to session
        let bk_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/bookings")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "table_id": table_id,
                            "customer_name": "Budi Santoso",
                            "customer_phone": "08123456789",
                            "guest_count": 3,
                            "start_time": (Utc::now() + Duration::minutes(15)).to_rfc3339(),
                            "duration_minutes": 120,
                            "dp_amount": 25000
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bk_res.status(), StatusCode::OK);
        let booking_id = read_json(bk_res).await["id"].as_str().unwrap().to_string();

        let checkin_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/bookings/{}/check-in", booking_id))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(checkin_res.status(), StatusCode::OK);
        let session_id = read_json(checkin_res).await["table_session"]["id"]
            .as_str()
            .unwrap()
            .to_string();

        // 2. Add Open Bill order on that session
        let ord_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/orders")
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "order_type": "dine_in",
                            "table_session_id": session_id,
                            "table_label": "Taman 05",
                            "from_pos": true,
                            "items": [{ "menu_id": menu_id, "quantity": 2 }]
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ord_res.status(), StatusCode::OK);

        // 3. Verify DP credit reduces net_unpaid_total by Rp25.000
        let bill_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/tables/{}/active-bill", BRANCH_KEMANG, table_id))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let bill = read_json(bill_res).await;
        assert_eq!(bill["dp_credit"], 25000);
        assert_eq!(
            bill["net_unpaid_total"].as_i64().unwrap(),
            bill["unpaid_total"].as_i64().unwrap() - 25000
        );

        // 4. Attempting to close unpaid table WITHOUT Manager PIN must fail (403)
        let bad_close = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/table-sessions/{}/close", session_id))
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(json!({ "manager_pin": "1234" }).to_string())) // Cashier PIN rejected!
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_close.status(), StatusCode::FORBIDDEN);

        // 5. Force-close WITH valid Manager PIN (1122) + mark_cleaning=true succeeds & writes AuditLog
        let ok_close = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/table-sessions/{}/close", session_id))
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "manager_pin": "1122",
                            "mark_cleaning": true,
                            "reason": "Tamu pindah ke Gazebo VIP"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ok_close.status(), StatusCode::OK);

        // Verify table is now in Cleaning state
        let mid_bill = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/tables/{}/active-bill", BRANCH_KEMANG, table_id))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(read_json(mid_bill).await["table"]["status"], "cleaning");

        // 6. Waiter marks table clean -> back to Available
        let clean_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/branches/{}/tables/{}/mark-clean", BRANCH_KEMANG, table_id))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(clean_res.status(), StatusCode::OK);
        assert_eq!(read_json(clean_res).await["status"], "available");
    }

    #[tokio::test]
    async fn test_security_hardening_auth_guards_rate_limit_and_upload_magic_bytes() {
        let (app, state) = test_app();
        let (menu_id, order_id) = {
            let store = state.store.read().await;
            (store.menus[0].id, store.orders[0].id)
        };

        // 1. Unauthenticated requests to sensitive financial & operational endpoints MUST fail with 401
        let dash_unauth = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/dashboard/summary")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(dash_unauth.status(), StatusCode::UNAUTHORIZED);
        assert_eq!(
            dash_unauth.headers().get("x-frame-options").unwrap(),
            "DENY"
        );
        assert_eq!(
            dash_unauth.headers().get("x-content-type-options").unwrap(),
            "nosniff"
        );

        let cash_unauth = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/payments/cash")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({"order_id": order_id, "cash_received": 999999}).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(cash_unauth.status(), StatusCode::UNAUTHORIZED);

        // Forged from_pos=true without staff JWT MUST be rejected with 401
        let forged_pos = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/orders")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "order_type": "dine_in",
                            "from_pos": true,
                            "items": [{ "menu_id": menu_id, "quantity": 1 }]
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(forged_pos.status(), StatusCode::UNAUTHORIZED);

        // 2. Brute-force login rate limiter blocks after 5 failed attempts with 429
        for _ in 0..5 {
            let res = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/auth/login")
                        .header("content-type", "application/json")
                        .body(Body::from(
                            json!({"email": "kasir@kopibotani.id", "password": "wrong-password"})
                                .to_string(),
                        ))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(res.status(), StatusCode::UNAUTHORIZED);
        }
        let blocked = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/auth/login")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({"email": "kasir@kopibotani.id", "password": "password123"})
                            .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(blocked.status(), StatusCode::TOO_MANY_REQUESTS);

        // 3. Disguised HTML payload uploaded as .png is rejected by binary magic-byte validator
        let owner_token = login_as_owner(&app).await;
        let fake_png = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/admin/upload-image")
                    .header("authorization", format!("Bearer {}", owner_token))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "filename": "evil.png",
                            "data_base64": "data:image/png;base64,PGh0bWw+PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0PjwvaHRtbD4="
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fake_png.status(), StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn test_ingredient_depletion_auto_disables_dependent_menu() {
        let (app, state) = test_app();

        // Pick a menu that has recipe_specs referencing an ingredient in BRANCH_KEMANG
        let (menu_id, ing_id) = {
            let store = state.store.read().await;
            let m = store
                .menus
                .iter()
                .find(|m| {
                    m.tenant_id == TENANT_KOPI_BOTANI
                        && m.recipe_specs.iter().any(|spec| {
                            store
                                .ingredients
                                .iter()
                                .any(|i| i.id == spec.ingredient_id && i.branch_id == BRANCH_KEMANG)
                        })
                })
                .expect("Menu with tracked ingredient should exist");
            (m.id, m.recipe_specs[0].ingredient_id)
        };

        // Zero out that ingredient's stock in BRANCH_KEMANG
        {
            let mut store = state.store.write().await;
            let ing = store
                .ingredients
                .iter_mut()
                .find(|i| i.id == ing_id && i.branch_id == BRANCH_KEMANG)
                .unwrap();
            ing.current_stock = 0.0;
        }

        // Public menu must automatically report is_available = false & stock_portion = 0
        let menu_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/public/pendopo-coffee/purwakarta/menu")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(menu_res.status(), StatusCode::OK);
        let menu_json = read_json(menu_res).await;
        let item = menu_json["items"]
            .as_array()
            .unwrap()
            .iter()
            .find(|it| it["id"].as_str() == Some(&menu_id.to_string()))
            .unwrap();
        assert_eq!(item["is_available"], false);
        assert_eq!(item["stock_portion"], 0);

        // Ordering that menu must be automatically rejected
        let owner_token = login_as_owner(&app).await;
        let ord_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/orders")
                    .header("authorization", format!("Bearer {}", owner_token))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "order_type": "takeaway",
                            "from_pos": true,
                            "items": [{ "menu_id": menu_id, "quantity": 1 }]
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ord_res.status(), StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn test_admin_user_crud_and_deactivated_user_blocked() {
        let (app, _) = test_app();
        let owner_token = login_as_owner(&app).await;
        let auth_hdr = format!("Bearer {}", owner_token);

        // 1. Owner creates a new Cashier user
        let create_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/admin/users")
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "full_name": "Siti Barista",
                            "email": "siti@pendopo.id",
                            "role": "cashier",
                            "branch_id": BRANCH_KEMANG,
                            "password": "StrongPassword123",
                            "cashier_pin": "4321"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(create_res.status(), StatusCode::OK);
        let created = read_json(create_res).await;
        let new_uid = created["id"].as_str().unwrap().to_string();
        assert_eq!(created["has_pin"], true);
        assert_eq!(created["is_active"], true);

        // 2. New cashier can log in with PIN 4321
        let pin_login = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/auth/login")
                    .header("content-type", "application/json")
                    .body(Body::from(json!({"cashier_pin": "4321"}).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(pin_login.status(), StatusCode::OK);

        // 3. Owner deactivates that user -> login immediately blocked with 403
        let patch_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/admin/users/{}", new_uid))
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(json!({"is_active": false}).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(patch_res.status(), StatusCode::OK);

        let blocked_login = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/auth/login")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({"email": "siti@pendopo.id", "password": "StrongPassword123"})
                            .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(blocked_login.status(), StatusCode::FORBIDDEN);

        // 4. Owner deletes user
        let del_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri(format!("/admin/users/{}", new_uid))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(del_res.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn test_fresh_install_setup_and_local_only_pos_kds_lock() {
        let mut cfg = Config::for_tests();
        cfg.fresh_install = true;
        cfg.setup_token = "SETUP-BRANDNEW99".to_string();
        let state = AppState::new(cfg, None);
        let app = build_router(state);

        // 1. Fresh install reports needs_setup = true
        let st_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/setup/status")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(read_json(st_res).await["needs_setup"], true);

        // 2. Wrong setup token rejected (401)
        let bad_setup = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/setup/bootstrap-owner")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "setup_token": "WRONG-TOKEN",
                            "cafe_name": "Kopi Pagi Baru",
                            "branch_name": "Cabang Pusat",
                            "city": "Bandung",
                            "owner_name": "Andi Owner",
                            "owner_email": "andi@kopipagi.id",
                            "owner_password": "SuperSecurePassword1!",
                            "owner_pin": "8899"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_setup.status(), StatusCode::UNAUTHORIZED);

        // 3. Valid setup token creates Owner & returns JWT, then permanently locks /setup
        let ok_setup = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/setup/bootstrap-owner")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "setup_token": "SETUP-BRANDNEW99",
                            "cafe_name": "Kopi Pagi Baru",
                            "branch_name": "Cabang Pusat",
                            "city": "Bandung",
                            "owner_name": "Andi Owner",
                            "owner_email": "andi@kopipagi.id",
                            "owner_password": "SuperSecurePassword1!",
                            "owner_pin": "8899"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ok_setup.status(), StatusCode::OK);
        let token = read_json(ok_setup).await["access_token"]
            .as_str()
            .unwrap()
            .to_string();

        // 4. Second setup attempt is permanently blocked (403)
        let second_setup = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/setup/bootstrap-owner")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "setup_token": "SETUP-BRANDNEW99",
                            "cafe_name": "Hacker Cafe",
                            "branch_name": "X",
                            "city": "X",
                            "owner_name": "Hacker",
                            "owner_email": "h@x.com",
                            "owner_password": "StrongPassword1!",
                            "owner_pin": "1111"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(second_setup.status(), StatusCode::FORBIDDEN);

        // 5. Local-Only Guard: Public IP calling KDS /branches/{id}/orders is BLOCKED (403)!
        let public_kds = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/orders", BRANCH_KEMANG))
                    .header("authorization", format!("Bearer {}", token))
                    .header("x-forwarded-for", "203.0.113.45")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(public_kds.status(), StatusCode::FORBIDDEN);

        // 6. Local LAN IP (192.168.1.25) calling KDS /branches/{id}/orders SUCCEEDS (200)!
        let lan_kds = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/orders", BRANCH_KEMANG))
                    .header("authorization", format!("Bearer {}", token))
                    .header("x-forwarded-for", "192.168.1.25")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(lan_kds.status(), StatusCode::OK);

        // 7. Public IP calling Public Website Menu STILL SUCCEEDS (200)!
        let public_menu = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/public/pendopo-coffee/purwakarta/menu")
                    .header("x-forwarded-for", "203.0.113.45")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(public_menu.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn test_device_pairing_lock_and_executive_reports() {
        let (app, _) = test_app();
        let token = login_as_owner(&app).await;
        let auth_hdr = format!("Bearer {}", token);

        // 1. Owner generates 1-time pairing code for a POS tablet
        let code_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/admin/devices/pairing-code")
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "device_name": "Tablet Kasir Utama",
                            "scope": "both",
                            "branch_id": BRANCH_KEMANG
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(code_res.status(), StatusCode::OK);
        let pairing_code = read_json(code_res).await["code"]
            .as_str()
            .unwrap()
            .to_string();

        // 2. Tablet redeems pairing code -> receives permanent device_token
        let pair_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/devices/pair")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "pairing_code": pairing_code,
                            "device_fingerprint": "iPad Safari 17"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(pair_res.status(), StatusCode::OK);
        let pair_json = read_json(pair_res).await;
        let dev_id = pair_json["device_id"].as_str().unwrap().to_string();
        let dev_token = pair_json["device_token"].as_str().unwrap().to_string();

        // 3. Owner enables strict Device Lock
        let pol_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri("/admin/devices/policy")
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(json!({"device_lock_enabled": true}).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(pol_res.status(), StatusCode::OK);

        // 4. Unpaired device calling KDS orders is BLOCKED (403)
        let unauth_dev = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/orders", BRANCH_KEMANG))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(unauth_dev.status(), StatusCode::FORBIDDEN);

        // 5. Paired tablet succeeds (200) EVEN from a dynamic ISP public IP!
        let paired_req = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/orders", BRANCH_KEMANG))
                    .header("authorization", &auth_hdr)
                    .header("x-device-token", &dev_token)
                    .header("x-forwarded-for", "114.122.45.89")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(paired_req.status(), StatusCode::OK);

        // 6. Owner revokes tablet -> immediately blocked (403)
        let rev_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri(format!("/admin/devices/{}", dev_id))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(rev_res.status(), StatusCode::OK);

        let after_rev = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/orders", BRANCH_KEMANG))
                    .header("authorization", &auth_hdr)
                    .header("x-device-token", &dev_token)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(after_rev.status(), StatusCode::FORBIDDEN);

        // 7. Executive Reports endpoint returns KPIs, branches, menus & transactions
        let rep_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/admin/reports?period=today")
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(rep_res.status(), StatusCode::OK);
        let rep = read_json(rep_res).await;
        assert!(rep["net_sales"].as_i64().unwrap() > 0);
        assert!(!rep["menu_sales"].as_array().unwrap().is_empty());
        assert!(!rep["branches"].as_array().unwrap().is_empty());
    }

    #[test]
    fn test_lan_cors_allows_private_ips_and_blocks_untrusted_public() {
        let configured = vec![
            "http://127.0.0.1:3000".to_string(),
            "https://pendopocoffee.id".to_string(),
        ];
        assert!(is_allowed_cors_origin("http://127.0.0.1:3000", &configured));
        assert!(is_allowed_cors_origin("http://localhost:3000", &configured));
        assert!(is_allowed_cors_origin("http://192.168.100.225:3000", &configured));
        assert!(is_allowed_cors_origin("http://10.0.1.25:3000", &configured));
        assert!(is_allowed_cors_origin("http://172.16.5.9:3000", &configured));
        assert!(is_allowed_cors_origin("https://pendopocoffee.id", &configured));
        assert!(!is_allowed_cors_origin("https://evil-attacker.com", &configured));
        assert!(!is_allowed_cors_origin("http://8.8.8.8:3000", &configured));
    }

    #[tokio::test]
    async fn test_recipe_bom_editor_hpp_auto_deduction_and_void_restore() {
        let state = AppState::new(Config::for_tests(), None);
        let app = build_router(state);

        let token = login_as_owner(&app).await;
        let auth_hdr = format!("Bearer {}", token);

        // 1. Create a fresh ingredient: Sirup Pandan (1000 ml, Rp 100/ml)
        let ing_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/branches/{}/ingredients", BRANCH_KEMANG))
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "name": "Sirup Pandan Test",
                            "unit": "ml",
                            "current_stock": 100.0,
                            "min_threshold": 20.0,
                            "unit_cost": 100
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ing_res.status(), StatusCode::OK);
        let ing = read_json(ing_res).await;
        let ing_id = ing["id"].as_str().unwrap().to_string();

        // 2. Create a new menu item (Rp 30.000) and attach BOM recipe (25 ml Sirup Pandan => HPP Rp 2.500, max 4 portions)
        let menu_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/admin/menus")
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "name": "Kopi Pandan Spesial",
                            "category": "Coffee",
                            "station": "bar",
                            "description": "Kopi susu pandan wangi",
                            "base_price": 30000,
                            "branch_id": BRANCH_KEMANG
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(menu_res.status(), StatusCode::OK);
        let menu = read_json(menu_res).await;
        let menu_id = menu["id"].as_str().unwrap().to_string();

        let rec_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PUT")
                    .uri(format!("/admin/menus/{}/recipe", menu_id))
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "recipe_specs": [
                                { "ingredient_id": ing_id, "quantity": 25.0 }
                            ],
                            "recipe_steps": ["Tuang 25ml sirup pandan", "Tambahkan susu & espresso"],
                            "auto_sync_cogs": true
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(rec_res.status(), StatusCode::OK);
        let updated_menu = read_json(rec_res).await;
        assert_eq!(updated_menu["cost_of_goods"].as_i64().unwrap(), 2500);
        assert_eq!(updated_menu["recipe_specs"].as_array().unwrap().len(), 1);

        // 3. Order 2 cups -> automatically deducts 50ml (remaining 50ml, max 2 cups left)
        let ord_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/orders")
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "branch_id": BRANCH_KEMANG,
                            "order_type": "takeaway",
                            "items": [
                                { "menu_id": menu_id, "quantity": 2 }
                            ]
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ord_res.status(), StatusCode::OK);
        let ord = read_json(ord_res).await;
        let order_id = ord["id"].as_str().unwrap().to_string();

        let inv_after = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/inventory", BRANCH_KEMANG))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let inv_json = read_json(inv_after).await;
        let pandan = inv_json["ingredients"]
            .as_array()
            .unwrap()
            .iter()
            .find(|i| i["id"].as_str() == Some(ing_id.as_str()))
            .unwrap();
        assert!((pandan["current_stock"].as_f64().unwrap() - 50.0).abs() < 0.01);

        // 4. Void order while still 'received' -> automatically restores 50ml back to 100ml!
        let void_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/orders/{}/void", order_id))
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({ "reason": "Salah input kasir" }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(void_res.status(), StatusCode::OK);

        let inv_restored = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/inventory", BRANCH_KEMANG))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let inv_restored_json = read_json(inv_restored).await;
        let pandan2 = inv_restored_json["ingredients"]
            .as_array()
            .unwrap()
            .iter()
            .find(|i| i["id"].as_str() == Some(ing_id.as_str()))
            .unwrap();
        assert!((pandan2["current_stock"].as_f64().unwrap() - 100.0).abs() < 0.01);

        // 5. Update ingredient unit_cost to Rp 120/ml -> linked menu HPP auto-recalculates to 25 * 120 = Rp 3.000!
        let upd_ing = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/branches/{}/ingredients/{}", BRANCH_KEMANG, ing_id))
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({ "unit_cost": 120 }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(upd_ing.status(), StatusCode::OK);

        let menus_after = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/admin/menus?branch_id={}", BRANCH_KEMANG))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let menus_json = read_json(menus_after).await;
        let m_after = menus_json
            .as_array()
            .unwrap()
            .iter()
            .find(|m| m["id"].as_str() == Some(menu_id.as_str()))
            .unwrap();
        assert_eq!(m_after["cost_of_goods"].as_i64().unwrap(), 3000);
        assert_eq!(m_after["bom_hpp"].as_i64().unwrap(), 3000);
        assert_eq!(m_after["bom_max_portions"].as_i64().unwrap(), 4);
    }

    #[tokio::test]
    async fn test_dynamic_facilities_crud_and_pos_menu_sync() {
        let state = AppState::new(Config::for_tests(), None);
        let app = build_router(state);

        // 1. Public facilities endpoint returns seeded Karaoke rooms immediately
        let pub_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/public/pendopo-coffee/facilities")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(pub_res.status(), StatusCode::OK);
        let seeded_facs = read_json(pub_res).await;
        assert!(seeded_facs.as_array().unwrap().len() >= 2);
        assert_eq!(seeded_facs[0]["category"].as_str().unwrap(), "Karaoke");

        // 2. Owner adds a brand-new facility for future cafe needs (e.g. Meja Billiard) with show_in_menu = true
        let token = login_as_owner(&app).await;
        let auth_hdr = format!("Bearer {}", token);
        let create_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/admin/facilities")
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "name": "Meja Billiard 9-Ball VIP",
                            "category": "Billiard",
                            "tagline": "Meja turnamen 9-feet + stik pro",
                            "description": "Area billiard santai di lantai 2.",
                            "base_price": 45000,
                            "pricing_unit": "per jam",
                            "capacity_label": "2-4 Orang",
                            "operating_hours": "12:00 - 23:00 WIB",
                            "location_area": "Lantai 2 Lounge",
                            "highlights": ["Meja 9-feet standar", "4 Stik Pro"],
                            "packages": [
                                { "name": "1 Jam", "duration_or_note": "60 Menit", "price": 45000 },
                                { "name": "2 Jam Hemat", "duration_or_note": "120 Menit", "price": 80000 }
                            ],
                            "show_in_menu": true,
                            "is_published": true
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(create_res.status(), StatusCode::OK);
        let created = read_json(create_res).await;
        let fac_id = created["id"].as_str().unwrap().to_string();
        let linked_menu_id = created["linked_menu_id"].as_str().unwrap().to_string();

        // 3. Verify the newly created Billiard facility automatically appeared in the Public Menu / POS catalog!
        let menu_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/public/pendopo-coffee/purwakarta/menu")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(menu_res.status(), StatusCode::OK);
        let menu_json = read_json(menu_res).await;
        let has_billiard_in_menu = menu_json["items"]
            .as_array()
            .unwrap()
            .iter()
            .any(|m| m["id"].as_str() == Some(linked_menu_id.as_str()));
        assert!(has_billiard_in_menu);

        // 4. Delete the facility -> linked menu item is also cleanly removed
        let del_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri(format!("/admin/facilities/{}", fac_id))
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(del_res.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn test_cms_hr_gps_face_attendance_payroll_and_accurate_pnl() {
        let state = AppState::new(Config::for_tests(), None);
        let app = build_router(state);

        let token = login_as_owner(&app).await;
        let auth_hdr = format!("Bearer {}", token);

        // 1. Verify GPS Geofence rejects clock-in from far away (Jakarta ~80km from Purwakarta)
        let far_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/attendance/clock-in")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "employee_code": "EMP-003",
                            "pin": "2222",
                            "latitude": -6.2000,
                            "longitude": 106.8166,
                            "face_verified": true,
                            "face_confidence": 95
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(far_res.status(), StatusCode::BAD_REQUEST);

        // 2. Verify Face Detection guard rejects clock-in when face_verified=false
        let no_face_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/attendance/clock-in")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "employee_code": "EMP-003",
                            "pin": "2222",
                            "latitude": -6.5441,
                            "longitude": 107.4462,
                            "face_verified": false,
                            "face_confidence": 10
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(no_face_res.status(), StatusCode::BAD_REQUEST);

        // 3. Valid GPS (inside 150m radius) + Face verified -> Clock-In & Clock-Out succeed!
        let ok_in = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/attendance/clock-in")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "employee_code": "EMP-003",
                            "pin": "2222",
                            "latitude": -6.54415,
                            "longitude": 107.44622,
                            "face_verified": true,
                            "face_confidence": 94
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ok_in.status(), StatusCode::OK);
        let in_json = read_json(ok_in).await;
        assert!(in_json["face_verified"].as_bool().unwrap());
        assert!(in_json["clock_in_distance_m"].as_i64().unwrap() < 50);

        let ok_out = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/attendance/clock-out")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "employee_code": "EMP-003",
                            "pin": "2222",
                            "latitude": -6.54412,
                            "longitude": 107.44620,
                            "face_verified": true,
                            "face_confidence": 96
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ok_out.status(), StatusCode::OK);

        // 4. Generate Payroll for current month & Approve it -> automatically reflected in P&L Report!
        let wib = chrono::FixedOffset::east_opt(7 * 3600).unwrap();
        let ym = chrono::Utc::now().with_timezone(&wib).format("%Y-%m").to_string();
        let gen_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/admin/payroll/generate")
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({ "period_month": ym }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(gen_res.status(), StatusCode::OK);
        let gen_json = read_json(gen_res).await;
        let run_id = gen_json["runs"][0]["id"].as_str().unwrap().to_string();
        let expected_payroll = gen_json["runs"][0]["total_net_pay"].as_i64().unwrap();
        assert!(expected_payroll > 0);

        let app_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/admin/payroll/{}/status", run_id))
                    .header("authorization", &auth_hdr)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({ "status": "approved" }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(app_res.status(), StatusCode::OK);

        // 5. Employee self-service portal returns personal Slip Gaji for EMP-003!
        let portal_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/attendance/my-portal")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "employee_code": "EMP-003",
                            "pin": "2222"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(portal_res.status(), StatusCode::OK);
        let portal_json = read_json(portal_res).await;
        assert!(!portal_json["payslips"].as_array().unwrap().is_empty());

        // 6. Financial Report P&L reconciles exact Gross - Discounts = Net Sales & includes Approved Payroll!
        let rep_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/admin/reports?period=month")
                    .header("authorization", &auth_hdr)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(rep_res.status(), StatusCode::OK);
        let rep = read_json(rep_res).await;
        assert_eq!(
            rep["gross_sales"].as_i64().unwrap() - rep["total_discounts"].as_i64().unwrap(),
            rep["net_sales"].as_i64().unwrap()
        );
        assert_eq!(
            rep["payroll_expense_total"].as_i64().unwrap(),
            expected_payroll
        );
        assert!(rep["operational_expense_total"].as_i64().unwrap() > 0);
    }

    #[tokio::test]
    async fn test_web_and_qr_transaction_security_hardening() {
        let (app, state) = test_app();

        // 1. Public table endpoint NEVER leaks 4-digit session_pin
        let pub_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/public/pendopo-coffee/purwakarta/tables/M12")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(pub_res.status(), StatusCode::OK);
        let pub_json = read_json(pub_res).await;
        assert_eq!(
            pub_json["active_session"]["session_pin"].as_str().unwrap_or(""),
            ""
        );

        // 2. Unauthenticated floor-layout endpoint strips sensitive live_summaries
        let fl_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/floor-layout", BRANCH_KEMANG))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(fl_res.status(), StatusCode::OK);
        let fl_json = read_json(fl_res).await;
        assert!(fl_json["live_summaries"].as_array().unwrap().is_empty());

        // 3. Unauthenticated admin table creation MUST be rejected (401)
        let unauth_tbl = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/admin/branches/{}/tables", BRANCH_KEMANG))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "code": "HACK1",
                            "label": "Rogue Table",
                            "floor": "Area Utama",
                            "capacity": 4,
                            "shape": "rect",
                            "pos_x": 100,
                            "pos_y": 100
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(unauth_tbl.status(), StatusCode::UNAUTHORIZED);

        // 4. Takeaway order cannot inject another table's active table_session_id
        let (sess_id, menu_id) = {
            let store = state.store.read().await;
            let s = store
                .table_sessions
                .iter()
                .find(|s| s.table_code == "M12")
                .unwrap();
            let m = store.menus.iter().find(|m| m.sku == "PND-SIG-01").unwrap();
            (s.id, m.id)
        };
        let inj_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/orders")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "branch_id": BRANCH_KEMANG,
                            "order_type": "takeaway",
                            "table_session_id": sess_id,
                            "items": [{"menu_id": menu_id, "quantity": 1}]
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(inj_res.status(), StatusCode::OK);
        let inj_json = read_json(inj_res).await;
        assert!(inj_json["table_session_id"].is_null());

        // 5. KDS PATCH /orders/{id}/status CANNOT bypass void_order by setting status=cancelled
        let order_id = inj_json["id"].as_str().unwrap().to_string();
        let kitchen_login = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/auth/login")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "email": "dapur@kopibotani.id",
                            "password": "password123"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(kitchen_login.status(), StatusCode::OK);
        let kitchen_token = read_json(kitchen_login).await["access_token"]
            .as_str()
            .unwrap()
            .to_string();

        let bypass_void = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/orders/{}/status", order_id))
                    .header("authorization", format!("Bearer {}", kitchen_token))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({ "status": "cancelled" }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bypass_void.status(), StatusCode::FORBIDDEN);

        // 6. Kitchen role CANNOT modify branch menu price_override
        let price_tamper = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/menus/{}/availability", menu_id))
                    .header("authorization", format!("Bearer {}", kitchen_token))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "branch_id": BRANCH_KEMANG,
                            "is_available": true,
                            "price_override": 0
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(price_tamper.status(), StatusCode::FORBIDDEN);

        // 7. Booking in the past or with negative DP MUST be rejected (400)
        let table_id = {
            let store = state.store.read().await;
            store.tables.iter().find(|t| t.code == "M01").unwrap().id
        };
        let bad_booking = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/bookings")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        serde_json::json!({
                            "branch_id": BRANCH_KEMANG,
                            "table_id": table_id,
                            "customer_name": "Tester",
                            "customer_phone": "08123456789",
                            "guest_count": 2,
                            "start_time": Utc::now() + Duration::hours(3),
                            "dp_amount": -50000
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_booking.status(), StatusCode::BAD_REQUEST);

        // 8. Public booking map lookup returns exact table & floor layout without exposing customer phone
        let map_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/public/bookings/lookup?code=BK-PWK-2041")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(map_res.status(), StatusCode::OK);
        let map_json = read_json(map_res).await;
        assert_eq!(map_json["booking_code"], "BK-PWK-2041");
        assert_eq!(map_json["table_code"], "M03");
        assert!(!map_json["tables"].as_array().unwrap().is_empty());
        assert!(map_json.get("customer_phone").is_none());
    }

    #[tokio::test]
    async fn test_booking_fee_and_preorder_qris_pricing() {
        let (app, state) = test_app();
        let owner_token = login_as_owner(&app).await;

        // 1. Owner configures Booking Fee = Rp75.000 in "table_fee" mode
        let upd_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/admin/branches/{}/settings", BRANCH_KEMANG))
                    .header("authorization", format!("Bearer {}", owner_token))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "booking_fee_amount": 75000,
                            "booking_fee_mode": "table_fee"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(upd_res.status(), StatusCode::OK);
        let upd_branch = read_json(upd_res).await;
        assert_eq!(upd_branch["booking_fee_amount"], 75000);
        assert_eq!(upd_branch["booking_fee_mode"], "table_fee");

        // Grab a free table & Eskober / Kopi Susu Warga menu
        let (table_id, menu_id) = {
            let store = state.store.read().await;
            let table = store
                .tables
                .iter()
                .find(|t| t.branch_id == BRANCH_KEMANG && t.status == crate::models::TableStatus::Available)
                .unwrap();
            let menu = store.menus.iter().find(|m| m.sku == "PND-SIG-01").unwrap();
            (table.id, menu.id)
        };

        // 2. Create booking + pre-order (2x menu) & request QRIS with payment_plan = "dp50"
        let start = (chrono::Utc::now() + chrono::Duration::hours(4)).to_rfc3339();
        let bk_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/bookings")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "table_id": table_id,
                            "customer_name": "Budi Preorder",
                            "customer_phone": "081234567890",
                            "guest_count": 2,
                            "start_time": start,
                            "preorder_summary": "2x Kopi Susu Warga"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bk_res.status(), StatusCode::OK);
        let bk_json = read_json(bk_res).await;
        assert_eq!(bk_json["booking_fee_amount"], 75000);
        assert_eq!(bk_json["booking_fee_mode"], "table_fee");
        let bk_id = bk_json["id"].as_str().unwrap().to_string();

        let ord_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/orders")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "order_type": "booking_preorder",
                            "booking_id": bk_id,
                            "items": [{"menu_id": menu_id, "quantity": 2}]
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ord_res.status(), StatusCode::OK);
        let ord_json = read_json(ord_res).await;
        let ord_id = ord_json["id"].as_str().unwrap().to_string();
        let menu_grand_total = ord_json["grand_total"].as_i64().unwrap();
        let expected_dp50_menu = (menu_grand_total + 1) / 2;

        // Request QRIS with "dp50" -> must charge Booking Fee (75.000) + 50% of Menu Grand Total
        let qris_dp_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/payments/qris")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "order_id": ord_id,
                            "provider": "midtrans",
                            "payment_plan": "dp50"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(qris_dp_res.status(), StatusCode::OK);
        let qris_dp_json = read_json(qris_dp_res).await;
        assert_eq!(
            qris_dp_json["amount"].as_i64().unwrap(),
            75000 + expected_dp50_menu
        );

        // Request QRIS with "full" -> must charge Booking Fee (75.000) + 100% Menu Grand Total
        let qris_full_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/payments/qris")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "order_id": ord_id,
                            "provider": "midtrans",
                            "payment_plan": "full"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(qris_full_res.status(), StatusCode::OK);
        let qris_full_json = read_json(qris_full_res).await;
        assert_eq!(
            qris_full_json["amount"].as_i64().unwrap(),
            75000 + menu_grand_total
        );

        // Settle via sandbox QRIS webhook & check in -> table_fee mode must NOT add dp_credit
        let sim_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/payments/qris/simulate-paid")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "external_ref": qris_full_json["external_ref"] }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(sim_res.status(), StatusCode::OK);

        let ci_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/bookings/{}/check-in", bk_id))
                    .header("authorization", format!("Bearer {}", owner_token))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ci_res.status(), StatusCode::OK);
        let ci_json = read_json(ci_res).await;
        assert_eq!(ci_json["table_session"]["dp_credit"], 0);

        // Verify pre-order is automatically attached to TableSession & visible in Cashier Open Bill as Paid!
        let bill_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/tables/{}/active-bill", BRANCH_KEMANG, table_id))
                    .header("authorization", format!("Bearer {}", owner_token))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bill_res.status(), StatusCode::OK);
        let bill_json = read_json(bill_res).await;
        assert_eq!(bill_json["orders"].as_array().unwrap().len(), 1);
        assert_eq!(bill_json["unpaid_orders_count"], 0);
        assert_eq!(bill_json["paid_total"].as_i64().unwrap(), menu_grand_total);
        assert_eq!(bill_json["dp_credit"], 0);

        // 3. Now test DP 50% Pre-Order + "deposit" Booking Fee (Rp50.000) -> Cashier Open Bill MUST show exact 50% remaining balance + Rp50.000 deposit credit!
        let upd_dep_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/admin/branches/{}/settings", BRANCH_KEMANG))
                    .header("authorization", format!("Bearer {}", owner_token))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "booking_fee_amount": 50000,
                            "booking_fee_mode": "deposit"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(upd_dep_res.status(), StatusCode::OK);

        let table2_id = {
            let store = state.store.read().await;
            store
                .tables
                .iter()
                .find(|t| t.branch_id == BRANCH_KEMANG && t.status == crate::models::TableStatus::Available)
                .unwrap()
                .id
        };
        let bk2_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/bookings")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "table_id": table2_id,
                            "customer_name": "Sari DP50",
                            "customer_phone": "081299988877",
                            "guest_count": 2,
                            "start_time": (chrono::Utc::now() + chrono::Duration::hours(5)).to_rfc3339(),
                            "dp_amount": 50000 + expected_dp50_menu,
                            "preorder_summary": "2x Kopi Susu Warga"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bk2_res.status(), StatusCode::OK);
        let bk2_id = read_json(bk2_res).await["id"].as_str().unwrap().to_string();

        let ord2_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/orders")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "branch_id": BRANCH_KEMANG,
                            "order_type": "booking_preorder",
                            "booking_id": bk2_id,
                            "items": [{"menu_id": menu_id, "quantity": 2}]
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ord2_res.status(), StatusCode::OK);
        let ord2_id = read_json(ord2_res).await["id"].as_str().unwrap().to_string();

        // Pay Booking Fee (50.000) + DP 50% Menu via QRIS
        let qris2_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/payments/qris")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "order_id": ord2_id,
                            "provider": "midtrans",
                            "payment_plan": "dp50"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(qris2_res.status(), StatusCode::OK);
        let qris2_ref = read_json(qris2_res).await["external_ref"]
            .as_str()
            .unwrap()
            .to_string();

        let sim2_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/payments/qris/simulate-paid")
                    .header("content-type", "application/json")
                    .body(Body::from(json!({ "external_ref": qris2_ref }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(sim2_res.status(), StatusCode::OK);

        // Before check-in, POS active-bill must report pending_booking_dp_credit == 50000 (NOT 50000 + menu DP!)
        let pre_bill_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/tables/{}/active-bill", BRANCH_KEMANG, table2_id))
                    .header("authorization", format!("Bearer {}", owner_token))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(pre_bill_res.status(), StatusCode::OK);
        let pre_bill_json = read_json(pre_bill_res).await;
        assert_eq!(pre_bill_json["pending_booking_dp_credit"], 50000);

        // Check-in attaches remaining 50% unpaid pre-order + Rp50.000 deposit credit
        let ci2_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/bookings/{}/check-in", bk2_id))
                    .header("authorization", format!("Bearer {}", owner_token))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ci2_res.status(), StatusCode::OK);
        let sess2_id = read_json(ci2_res).await["table_session"]["id"]
            .as_str()
            .unwrap()
            .to_string();

        let bill2_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/branches/{}/tables/{}/active-bill", BRANCH_KEMANG, table2_id))
                    .header("authorization", format!("Bearer {}", owner_token))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bill2_res.status(), StatusCode::OK);
        let bill2_json = read_json(bill2_res).await;
        let expected_remaining_menu = menu_grand_total - expected_dp50_menu;
        assert_eq!(bill2_json["unpaid_orders_count"], 1);
        assert_eq!(
            bill2_json["unpaid_total"].as_i64().unwrap(),
            expected_remaining_menu
        );
        assert_eq!(bill2_json["dp_credit"], 50000);
        // Remaining 50% menu (28.875) covered cleanly by Rp50.000 deposit -> net_unpaid_total == 0!
        assert_eq!(
            bill2_json["net_unpaid_total"].as_i64().unwrap(),
            (expected_remaining_menu - 50000).max(0)
        );

        // Settle combined Open Bill -> verify Payment.amount matches net_payable (0 cash collected, dp_credit_applied == remaining_menu)
        let settle_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/table-sessions/{}/settle", sess2_id))
                    .header("authorization", format!("Bearer {}", owner_token))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "method": "cash",
                            "cash_received": 0,
                            "close_table": true,
                            "mark_cleaning": false
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(settle_res.status(), StatusCode::OK);
        let settle_json = read_json(settle_res).await;
        assert_eq!(
            settle_json["dp_credit_applied"].as_i64().unwrap(),
            expected_remaining_menu
        );
        assert_eq!(settle_json["total_paid"].as_i64().unwrap(), 0);
    }
}
