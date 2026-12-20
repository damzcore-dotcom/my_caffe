use axum::{
    extract::{Path, State},
    Json,
};
use chrono::{DateTime, Duration, Utc};
use serde::Deserialize;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{Booking, BookingStatus, RoleCode, TableSession, TableStatus, WsEvent};
use crate::modules::auth::{ensure_roles, ensure_tenant_access, Claims};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct CreateBookingRequest {
    pub branch_id: Uuid,
    pub table_id: Uuid,
    pub customer_name: String,
    pub customer_phone: String,
    pub guest_count: i32,
    pub start_time: DateTime<Utc>,
    pub duration_minutes: Option<i64>,
    pub dp_amount: Option<i64>,
    pub preorder_summary: Option<String>,
    pub notes: Option<String>,
}

/// GET /branches/{branch_id}/bookings (Staff JWT required to protect customer phone PII)
pub async fn list_branch_bookings(
    claims: Claims,
    Path(branch_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<Booking>>> {
    ensure_roles(
        &claims,
        &[
            RoleCode::Cashier,
            RoleCode::BranchManager,
            RoleCode::Owner,
            RoleCode::Waiter,
        ],
    )?;
    let store = state.store.read().await;
    let branch = store
        .branches
        .iter()
        .find(|b| b.id == branch_id)
        .ok_or_else(|| AppError::NotFound("Cabang tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, branch.tenant_id)?;
    let mut bookings: Vec<Booking> = store
        .bookings
        .iter()
        .filter(|b| b.branch_id == branch_id)
        .cloned()
        .collect();
    bookings.sort_by_key(|b| b.start_time);
    Ok(Json(bookings))
}

/// POST /bookings — Enforces anti-overlap on same table & 10-minute payment hold
pub async fn create_booking(
    State(state): State<AppState>,
    Json(payload): Json<CreateBookingRequest>,
) -> AppResult<Json<Booking>> {
    if payload.customer_name.trim().is_empty() || payload.customer_name.trim().len() > 120 {
        return Err(AppError::BadRequest(
            "Nama pemesan wajib diisi (maksimal 120 karakter)".into(),
        ));
    }
    if payload.customer_phone.trim().is_empty() || payload.customer_phone.trim().len() > 32 {
        return Err(AppError::BadRequest(
            "Nomor WhatsApp/telepon pemesan wajib diisi".into(),
        ));
    }
    if payload.guest_count <= 0 {
        return Err(AppError::BadRequest("Jumlah tamu minimal 1 orang".into()));
    }
    if let Some(ref pre) = payload.preorder_summary {
        if pre.len() > 500 {
            return Err(AppError::BadRequest(
                "Ringkasan pre-order maksimal 500 karakter".into(),
            ));
        }
    }

    let duration_mins = payload.duration_minutes.unwrap_or(120).clamp(30, 360);
    let end_time = payload.start_time + Duration::minutes(duration_mins);
    let now = Utc::now();

    if payload.start_time < now - Duration::minutes(15) {
        return Err(AppError::BadRequest(
            "Waktu reservasi tidak boleh di masa lalu".into(),
        ));
    }
    if payload.start_time > now + Duration::days(90) {
        return Err(AppError::BadRequest(
            "Reservasi hanya dapat dibuat maksimal 90 hari ke depan".into(),
        ));
    }

    let mut store = state.store.write().await;

    let table = store
        .tables
        .iter()
        .find(|t| t.id == payload.table_id && t.branch_id == payload.branch_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Meja tidak ditemukan pada cabang ini".into()))?;

    if payload.guest_count > table.capacity {
        return Err(AppError::BadRequest(format!(
            "Kapasitas {} hanya {} orang",
            table.label, table.capacity
        )));
    }

    // Expire any stale 10-minute holds before checking overlap & free idle reserved tables
    let mut expired_table_ids: Vec<Uuid> = Vec::new();
    for b in &mut store.bookings {
        if b.status == BookingStatus::PendingPayment {
            if let Some(exp) = b.hold_expires_at {
                if exp < now {
                    b.status = BookingStatus::Expired;
                    expired_table_ids.push(b.table_id);
                }
            }
        }
    }
    for tid in expired_table_ids {
        let still_booked = store.bookings.iter().any(|b| {
            b.table_id == tid
                && matches!(
                    b.status,
                    BookingStatus::PendingPayment | BookingStatus::Confirmed | BookingStatus::CheckedIn
                )
        });
        if !still_booked {
            if let Some(t) = store.tables.iter_mut().find(|t| t.id == tid) {
                if t.status == TableStatus::Reserved {
                    t.status = TableStatus::Available;
                }
            }
        }
    }

    // Strict overlap check: matches PostgreSQL EXCLUDE USING gist (table_id WITH =, booking_range WITH &&)
    let has_overlap = store.bookings.iter().any(|b| {
        b.table_id == payload.table_id
            && matches!(
                b.status,
                BookingStatus::PendingPayment | BookingStatus::Confirmed | BookingStatus::CheckedIn
            )
            && b.start_time < end_time
            && payload.start_time < b.end_time
    });

    if has_overlap {
        return Err(AppError::Conflict(format!(
            "{} sudah dipesan pada rentang waktu tersebut. Silakan pilih meja atau jam lain.",
            table.label
        )));
    }

    // Validate DP amount: never accept negative or absurd values (max Rp 50.000.000)
    let raw_dp = payload.dp_amount.unwrap_or(100_000);
    if !(0..=50_000_000).contains(&raw_dp) {
        return Err(AppError::BadRequest(
            "Nominal DP booking tidak valid".into(),
        ));
    }
    let dp_amount = raw_dp;
    let booking_code = format!(
        "BK-{}-{:04}",
        table.code.to_uppercase(),
        (Uuid::new_v4().as_u128() % 9000) + 1000
    );

    let booking = Booking {
        id: Uuid::new_v4(),
        tenant_id: table.tenant_id,
        branch_id: payload.branch_id,
        table_id: payload.table_id,
        table_label: table.label.clone(),
        booking_code,
        customer_name: payload.customer_name.trim().to_string(),
        customer_phone: payload.customer_phone.trim().to_string(),
        guest_count: payload.guest_count,
        start_time: payload.start_time,
        end_time,
        dp_amount,
        dp_paid: dp_amount == 0,
        dp_credit_transferred: false,
        hold_expires_at: if dp_amount > 0 {
            Some(now + Duration::minutes(10))
        } else {
            None
        },
        status: if dp_amount == 0 {
            BookingStatus::Confirmed
        } else {
            BookingStatus::PendingPayment
        },
        preorder_summary: payload.preorder_summary,
        notes: payload.notes,
        created_at: now,
    };

    store.bookings.push(booking.clone());

    if let Some(t) = store.tables.iter_mut().find(|t| t.id == payload.table_id) {
        if t.status == TableStatus::Available {
            t.status = TableStatus::Reserved;
        }
    }
    drop(store);

    state
        .broadcast_branch(
            payload.branch_id,
            WsEvent::TableStatusUpdated {
                table_id: payload.table_id,
                table_code: table.code,
                status: TableStatus::Reserved,
            },
        )
        .await;

    Ok(Json(booking))
}

/// POST /bookings/{booking_id}/check-in — Marks booking checked in & opens active table session (Staff JWT required)
pub async fn checkin_booking(
    claims: Claims,
    Path(booking_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<serde_json::Value>> {
    ensure_roles(
        &claims,
        &[
            RoleCode::Cashier,
            RoleCode::BranchManager,
            RoleCode::Owner,
            RoleCode::Waiter,
        ],
    )?;
    let mut store = state.store.write().await;

    let idx = store
        .bookings
        .iter()
        .position(|b| b.id == booking_id)
        .ok_or_else(|| AppError::NotFound("Booking tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.bookings[idx].tenant_id)?;

    let b_status = store.bookings[idx].status.clone();
    if matches!(b_status, BookingStatus::Cancelled | BookingStatus::Expired) {
        return Err(AppError::BadRequest(
            "Booking sudah dibatalkan atau kedaluwarsa".into(),
        ));
    }
    if matches!(b_status, BookingStatus::CheckedIn | BookingStatus::Completed) {
        return Err(AppError::Conflict(
            "Booking ini sudah di-check-in sebelumnya".into(),
        ));
    }
    if b_status == BookingStatus::PendingPayment {
        if let Some(exp) = store.bookings[idx].hold_expires_at {
            if exp < Utc::now() {
                store.bookings[idx].status = BookingStatus::Expired;
                return Err(AppError::BadRequest(
                    "Masa tahan pembayaran DP booking (10 menit) telah kedaluwarsa".into(),
                ));
            }
        }
    }

    // Staff check-in confirms arrival & DP payment once; dp_credit_transferred guarantees zero double-credit!
    let eligible_dp_credit =
        if !store.bookings[idx].dp_credit_transferred && store.bookings[idx].dp_amount > 0 {
            store.bookings[idx].dp_amount
        } else {
            0
        };

    store.bookings[idx].status = BookingStatus::CheckedIn;
    store.bookings[idx].dp_paid = true;
    store.bookings[idx].hold_expires_at = None;
    if eligible_dp_credit > 0 {
        store.bookings[idx].dp_credit_transferred = true;
    }
    let booking = store.bookings[idx].clone();

    let table_code = store
        .tables
        .iter_mut()
        .find(|t| t.id == booking.table_id)
        .map(|t| {
            t.status = TableStatus::Occupied;
            t.code.clone()
        })
        .unwrap_or_else(|| "M00".to_string());

    // Open active table session if none exists (carrying over verified DP credit exactly once!)
    let session = if let Some(s) = store
        .table_sessions
        .iter_mut()
        .find(|s| s.table_id == booking.table_id && s.status == "active")
    {
        s.booking_id = Some(booking.id);
        if eligible_dp_credit > 0 {
            s.dp_credit += eligible_dp_credit;
        }
        s.clone()
    } else {
        let pin = format!("{:04}", (Uuid::new_v4().as_u128() % 9000) + 1000);
        let new_sess = TableSession {
            id: Uuid::new_v4(),
            tenant_id: booking.tenant_id,
            branch_id: booking.branch_id,
            table_id: booking.table_id,
            table_code: table_code.clone(),
            table_label: booking.table_label.clone(),
            session_pin: pin,
            guest_count: booking.guest_count,
            status: "active".to_string(),
            booking_id: Some(booking.id),
            dp_credit: eligible_dp_credit,
            opened_at: Utc::now(),
            closed_at: None,
        };
        store.table_sessions.push(new_sess.clone());
        new_sess
    };

    drop(store);

    state
        .broadcast_branch(
            booking.branch_id,
            WsEvent::TableStatusUpdated {
                table_id: booking.table_id,
                table_code,
                status: TableStatus::Occupied,
            },
        )
        .await;

    Ok(Json(serde_json::json!({
        "booking": booking,
        "table_session": session
    })))
}

/// POST /bookings/{booking_id}/cancel (Staff JWT required)
pub async fn cancel_booking(
    claims: Claims,
    Path(booking_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<Booking>> {
    ensure_roles(
        &claims,
        &[RoleCode::Cashier, RoleCode::BranchManager, RoleCode::Owner],
    )?;
    let mut store = state.store.write().await;

    let idx = store
        .bookings
        .iter()
        .position(|b| b.id == booking_id)
        .ok_or_else(|| AppError::NotFound("Booking tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.bookings[idx].tenant_id)?;

    store.bookings[idx].status = BookingStatus::Cancelled;
    let booking = store.bookings[idx].clone();

    if let Some(t) = store.tables.iter_mut().find(|t| t.id == booking.table_id) {
        if t.status == TableStatus::Reserved {
            t.status = TableStatus::Available;
        }
    }

    Ok(Json(booking))
}
