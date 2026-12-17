use axum::{
    extract::State,
    http::HeaderMap,
    Json,
};
use chrono::Utc;
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{MerchantTier, Payment, PaymentMethod, PaymentStatus, RoleCode, WsEvent};
use crate::modules::auth::{
    constant_time_eq, ensure_roles, ensure_tenant_access, Claims, OptionalClaims,
};
use crate::state::AppState;

type HmacSha256 = Hmac<Sha256>;

#[derive(Debug, Deserialize)]
pub struct CreateQrisPaymentRequest {
    pub order_id: Uuid,
    pub provider: Option<String>,
    pub apply_dp_credit: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct CreateCashPaymentRequest {
    pub order_id: Uuid,
    pub cash_received: i64,
    pub apply_dp_credit: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct CashPaymentResponse {
    pub payment: Payment,
    pub dp_credit_applied: i64,
    pub net_payable: i64,
    pub cash_received: i64,
    pub change_amount: i64,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PaymentWebhookPayload {
    pub external_ref: String,
    pub status: String, // "paid" | "failed" | "expired"
    pub amount: i64,
}

/// Bank Indonesia QRIS MDR rules effective 1 October 2026:
/// - Usaha Mikro: Free up to Rp500.000, above that 0.3%
/// - Usaha Kecil/Menengah/Besar: Free up to Rp100.000, above that 0.7%
pub fn compute_qris_mdr(tier: &MerchantTier, amount: i64) -> i64 {
    match tier {
        MerchantTier::Micro => {
            if amount <= 500_000 {
                0
            } else {
                (amount * 3) / 1000
            }
        }
        MerchantTier::SmallMediumLarge => {
            if amount <= 100_000 {
                0
            } else {
                (amount * 7) / 1000
            }
        }
    }
}

pub fn sign_webhook_payload(secret: &str, body: &str) -> String {
    let mut mac =
        HmacSha256::new_from_slice(secret.as_bytes()).expect("HMAC accepts keys of any size");
    mac.update(body.as_bytes());
    hex::encode(mac.finalize().into_bytes())
}

/// POST /payments/qris — Creates a dynamic QRIS payment bound to order grand_total
pub async fn create_qris_payment(
    OptionalClaims(maybe_claims): OptionalClaims,
    State(state): State<AppState>,
    Json(payload): Json<CreateQrisPaymentRequest>,
) -> AppResult<Json<Payment>> {
    let mut store = state.store.write().await;

    let order_idx = store
        .orders
        .iter()
        .position(|o| o.id == payload.order_id)
        .ok_or_else(|| AppError::NotFound("Pesanan tidak ditemukan".into()))?;

    if store.orders[order_idx].payment_status == PaymentStatus::Paid {
        return Err(AppError::Conflict("Pesanan ini sudah lunas".into()));
    }

    // Apply active table session DP credit ONLY if authorized staff requested it
    let mut dp_applied: i64 = 0;
    let cur_order_total = store.orders[order_idx].grand_total;
    if payload.apply_dp_credit.unwrap_or(false) {
        let claims = maybe_claims.as_ref().ok_or_else(|| {
            AppError::Unauthorized("Otorisasi staf diperlukan untuk menerapkan kredit DP".into())
        })?;
        ensure_roles(
            claims,
            &[RoleCode::Cashier, RoleCode::BranchManager, RoleCode::Owner],
        )?;
        ensure_tenant_access(claims, store.orders[order_idx].tenant_id)?;
        if let Some(sess_id) = store.orders[order_idx].table_session_id {
            if let Some(sess) = store
                .table_sessions
                .iter_mut()
                .find(|s| s.id == sess_id && s.status == "active")
            {
                dp_applied = sess.dp_credit.min(cur_order_total).max(0);
                if dp_applied > 0 {
                    sess.dp_credit -= dp_applied;
                }
            }
            if dp_applied > 0 {
                store.orders[order_idx].discount_amount += dp_applied;
                store.orders[order_idx].grand_total -= dp_applied;
                if store.orders[order_idx].promo_code.is_none() {
                    store.orders[order_idx].promo_code = Some("DP-RESERVASI".into());
                }
            }
        }
    }

    let order = store.orders[order_idx].clone();
    let payable = order.grand_total.max(0);

    let tier = store
        .tenants
        .iter()
        .find(|t| t.id == order.tenant_id)
        .map(|t| t.merchant_tier.clone())
        .unwrap_or(MerchantTier::Micro);

    let mdr_fee = compute_qris_mdr(&tier, payable);
    let external_ref = format!("QRIS-{}-{}", order.order_number, &Uuid::new_v4().to_string()[..8]);
    let provider = payload.provider.unwrap_or_else(|| "midtrans".to_string());

    // EMVCo-style dynamic QRIS payload string
    let qris_payload = format!(
        "00020101021226570014ID.CO.QRIS.WWW0215ID10260000482152045812530336054{:02}{}5802ID5919PENDOPO COFFEE PWK6010PURWAKARTA62200116{}6304A1B2",
        payable.to_string().len(),
        payable,
        external_ref
    );

    let payment = Payment {
        id: Uuid::new_v4(),
        tenant_id: order.tenant_id,
        branch_id: order.branch_id,
        order_id: order.id,
        method: PaymentMethod::Qris,
        provider,
        external_ref,
        qris_payload: Some(qris_payload),
        amount: payable,
        mdr_fee,
        status: if payable == 0 {
            PaymentStatus::Paid
        } else {
            PaymentStatus::Pending
        },
        paid_at: if payable == 0 { Some(Utc::now()) } else { None },
        created_at: Utc::now(),
    };

    if payable == 0 {
        store.orders[order_idx].payment_status = PaymentStatus::Paid;
        store.orders[order_idx].updated_at = Utc::now();
    }

    store.payments.push(payment.clone());
    Ok(Json(payment))
}

/// POST /payments/cash — Marks order paid via Cash (Staff JWT required) & updates open cashier shift
pub async fn create_cash_payment(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<CreateCashPaymentRequest>,
) -> AppResult<Json<CashPaymentResponse>> {
    ensure_roles(
        &claims,
        &[RoleCode::Cashier, RoleCode::BranchManager, RoleCode::Owner],
    )?;
    let mut store = state.store.write().await;

    let order_idx = store
        .orders
        .iter()
        .position(|o| o.id == payload.order_id)
        .ok_or_else(|| AppError::NotFound("Pesanan tidak ditemukan".into()))?;

    ensure_tenant_access(&claims, store.orders[order_idx].tenant_id)?;

    if store.orders[order_idx].payment_status == PaymentStatus::Paid {
        return Err(AppError::Conflict("Pesanan sudah lunas".into()));
    }

    let mut dp_credit_applied: i64 = 0;
    let cur_cash_total = store.orders[order_idx].grand_total;
    if payload.apply_dp_credit.unwrap_or(false) {
        if let Some(sess_id) = store.orders[order_idx].table_session_id {
            if let Some(sess) = store
                .table_sessions
                .iter()
                .find(|s| s.id == sess_id && s.status == "active")
            {
                dp_credit_applied = sess.dp_credit.min(cur_cash_total).max(0);
            }
        }
    }

    let net_payable = (store.orders[order_idx].grand_total - dp_credit_applied).max(0);
    if payload.cash_received < net_payable {
        return Err(AppError::BadRequest(format!(
            "Uang tunai kurang. Sisa tagihan setelah DP Rp{}",
            net_payable
        )));
    }

    // Consume DP credit & adjust order total cleanly
    if dp_credit_applied > 0 {
        if let Some(sess_id) = store.orders[order_idx].table_session_id {
            if let Some(sess) = store
                .table_sessions
                .iter_mut()
                .find(|s| s.id == sess_id && s.status == "active")
            {
                sess.dp_credit = (sess.dp_credit - dp_credit_applied).max(0);
            }
        }
        store.orders[order_idx].discount_amount += dp_credit_applied;
        store.orders[order_idx].grand_total = net_payable;
        if store.orders[order_idx].promo_code.is_none() {
            store.orders[order_idx].promo_code = Some("DP-RESERVASI".into());
        }
    }

    let now = Utc::now();
    store.orders[order_idx].payment_status = PaymentStatus::Paid;
    store.orders[order_idx].updated_at = now;
    let order = store.orders[order_idx].clone();

    // Update current open shift expected cash with actual cash collected (net_payable)
    if net_payable > 0 {
        if let Some(shift) = store
            .shifts
            .iter_mut()
            .find(|s| s.branch_id == order.branch_id && s.status == "open")
        {
            shift.expected_cash += net_payable;
        }
    }

    let payment = Payment {
        id: Uuid::new_v4(),
        tenant_id: order.tenant_id,
        branch_id: order.branch_id,
        order_id: order.id,
        method: PaymentMethod::Cash,
        provider: "cash".to_string(),
        external_ref: format!("CASH-{}", order.order_number),
        qris_payload: None,
        amount: net_payable,
        mdr_fee: 0,
        status: PaymentStatus::Paid,
        paid_at: Some(now),
        created_at: now,
    };

    store.payments.push(payment.clone());
    drop(store);

    state
        .broadcast_branch(
            order.branch_id,
            WsEvent::PaymentPaid {
                order_id: order.id,
                payment_id: payment.id,
                method: PaymentMethod::Cash,
                amount: net_payable,
            },
        )
        .await;

    Ok(Json(CashPaymentResponse {
        payment,
        dp_credit_applied,
        net_payable,
        cash_received: payload.cash_received,
        change_amount: (payload.cash_received - net_payable).max(0),
    }))
}

/// POST /webhooks/payment — Verified HMAC-SHA256 signature & strictly idempotent
pub async fn handle_payment_webhook(
    headers: HeaderMap,
    State(state): State<AppState>,
    body: String,
) -> AppResult<Json<serde_json::Value>> {
    let provided_sig = headers
        .get("x-signature")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| AppError::Unauthorized("Missing X-Signature webhook header".into()))?;

    let expected_sig = sign_webhook_payload(&state.config.qris_webhook_secret, &body);
    if !constant_time_eq(provided_sig.as_bytes(), expected_sig.as_bytes()) {
        return Err(AppError::Unauthorized(
            "Invalid webhook HMAC-SHA256 signature".into(),
        ));
    }

    let payload: PaymentWebhookPayload = serde_json::from_str(&body)
        .map_err(|e| AppError::BadRequest(format!("Invalid webhook JSON: {}", e)))?;

    let mut store = state.store.write().await;

    let pay_idx = store
        .payments
        .iter()
        .position(|p| p.external_ref == payload.external_ref)
        .ok_or_else(|| AppError::NotFound("Referensi pembayaran tidak ditemukan".into()))?;

    // Idempotency: ignore duplicate paid webhooks cleanly
    if store.payments[pay_idx].status == PaymentStatus::Paid {
        return Ok(Json(serde_json::json!({
            "ok": true,
            "idempotent_duplicate": true,
            "external_ref": payload.external_ref
        })));
    }

    if payload.amount != store.payments[pay_idx].amount {
        return Err(AppError::BadRequest(
            "Nominal webhook tidak sesuai nominal transaksi".into(),
        ));
    }

    let now = Utc::now();
    let new_status = match payload.status.as_str() {
        "paid" | "settlement" => PaymentStatus::Paid,
        "expired" => PaymentStatus::Expired,
        _ => PaymentStatus::Failed,
    };

    store.payments[pay_idx].status = new_status.clone();
    if new_status == PaymentStatus::Paid {
        store.payments[pay_idx].paid_at = Some(now);
    }

    let payment = store.payments[pay_idx].clone();

    if new_status == PaymentStatus::Paid {
        if payment.external_ref.starts_with("QRIS-TAB-") {
            // Combined Open Bill settlement: mark all unpaid non-void orders in the same table session as Paid
            let target_session_id = store
                .orders
                .iter()
                .find(|o| o.id == payment.order_id)
                .and_then(|o| o.table_session_id);

            if let Some(sess_id) = target_session_id {
                for ord in store.orders.iter_mut() {
                    if ord.table_session_id == Some(sess_id)
                        && ord.status != crate::models::OrderStatus::Cancelled
                        && ord.status != crate::models::OrderStatus::Refunded
                        && ord.payment_status != PaymentStatus::Paid
                    {
                        ord.payment_status = PaymentStatus::Paid;
                        ord.updated_at = now;
                    }
                }
                if let Some(sess) = store.table_sessions.iter_mut().find(|s| s.id == sess_id) {
                    sess.dp_credit = 0;
                }
            }
        } else if let Some(order) = store.orders.iter_mut().find(|o| o.id == payment.order_id) {
            order.payment_status = PaymentStatus::Paid;
            order.updated_at = now;
        }
    }
    drop(store);

    if new_status == PaymentStatus::Paid {
        state
            .broadcast_branch(
                payment.branch_id,
                WsEvent::PaymentPaid {
                    order_id: payment.order_id,
                    payment_id: payment.id,
                    method: PaymentMethod::Qris,
                    amount: payment.amount,
                },
            )
            .await;
    }

    Ok(Json(serde_json::json!({
        "ok": true,
        "idempotent_duplicate": false,
        "payment_id": payment.id,
        "status": payment.status
    })))
}

/// Sandbox-only helper to simulate QRIS payment through the verified webhook pipeline.
/// Strictly disabled when Payment Gateway environment is set to "production".
pub async fn simulate_qris_paid(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> AppResult<Json<serde_json::Value>> {
    let external_ref = payload
        .get("external_ref")
        .and_then(|v| v.as_str())
        .ok_or_else(|| AppError::BadRequest("external_ref wajib diisi".into()))?
        .to_string();

    let (amount, is_production) = {
        let store = state.store.read().await;
        let pay = store
            .payments
            .iter()
            .find(|p| p.external_ref == external_ref)
            .ok_or_else(|| AppError::NotFound("Transaksi QRIS tidak ditemukan".into()))?;
        let prod = store
            .payment_settings
            .iter()
            .find(|s| s.tenant_id == pay.tenant_id)
            .map(|s| s.environment.eq_ignore_ascii_case("production"))
            .unwrap_or(false);
        (pay.amount, prod)
    };

    if is_production {
        return Err(AppError::Forbidden(
            "Simulasi bayar QRIS dinonaktifkan pada mode Production! Pembayaran hanya dapat dikonfirmasi melalui webhook resmi Midtrans/Xendit/DOKU.".into(),
        ));
    }

    let webhook_body = serde_json::to_string(&PaymentWebhookPayload {
        external_ref,
        status: "paid".to_string(),
        amount,
    })
    .map_err(|e| AppError::Internal(e.to_string()))?;

    let sig = sign_webhook_payload(&state.config.qris_webhook_secret, &webhook_body);
    let mut headers = HeaderMap::new();
    headers.insert(
        "x-signature",
        sig.parse().map_err(|_| AppError::Internal("Header error".into()))?,
    );

    handle_payment_webhook(headers, State(state), webhook_body).await
}
