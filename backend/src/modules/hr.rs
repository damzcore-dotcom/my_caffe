use std::fs;
use std::path::PathBuf;

use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::{FixedOffset, Timelike, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{
    AttendanceRecord, AttendanceSettings, AttendanceStatus, AuditLog, Employee, PayrollItem,
    PayrollRun, PayrollStatus, RoleCode, SalaryType,
};
use crate::modules::auth::{ensure_roles, ensure_tenant_access, hash_secret, verify_secret, Claims};
use crate::state::{AppState, TENANT_KOPI_BOTANI};

fn wib_offset() -> FixedOffset {
    FixedOffset::east_opt(7 * 3600).unwrap()
}

/// Computes exact geodesic distance in meters using the Haversine formula
pub fn haversine_meters(lat1: f64, lng1: f64, lat2: f64, lng2: f64) -> f64 {
    let r = 6_371_000.0_f64;
    let d_lat = (lat2 - lat1).to_radians();
    let d_lng = (lng2 - lng1).to_radians();
    let a = (d_lat / 2.0).sin().powi(2)
        + lat1.to_radians().cos() * lat2.to_radians().cos() * (d_lng / 2.0).sin().powi(2);
    let c = 2.0 * a.sqrt().atan2((1.0 - a).sqrt());
    r * c
}

fn parse_hhmm_minutes(hhmm: &str) -> Option<i32> {
    let mut parts = hhmm.trim().split(':');
    let h: i32 = parts.next()?.parse().ok()?;
    let m: i32 = parts.next()?.parse().ok()?;
    if (0..=23).contains(&h) && (0..=59).contains(&m) {
        Some(h * 60 + m)
    } else {
        None
    }
}

fn decode_base64_simple(input: &str) -> Result<Vec<u8>, String> {
    let cleaned: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if cleaned.len() % 4 != 0 {
        return Err("Invalid base64".into());
    }
    let mut out = Vec::with_capacity((cleaned.len() / 4) * 3);
    let val = |c: u8| -> Result<u8, String> {
        match c {
            b'A'..=b'Z' => Ok(c - b'A'),
            b'a'..=b'z' => Ok(c - b'a' + 26),
            b'0'..=b'9' => Ok(c - b'0' + 52),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err("Invalid base64 char".into()),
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

fn save_attendance_photo(data_url: &str) -> AppResult<String> {
    let raw = if let Some((_, b64)) = data_url.split_once(',') {
        b64
    } else {
        data_url
    };
    let bytes = decode_base64_simple(raw)
        .map_err(|_| AppError::BadRequest("Format foto selfie absen tidak valid".into()))?;
    if bytes.is_empty() || bytes.len() > 4 * 1024 * 1024 {
        return Err(AppError::BadRequest(
            "Ukuran foto selfie absen maksimal 4 MB".into(),
        ));
    }
    let ext = if bytes.len() >= 3 && bytes[..3] == [0xFF, 0xD8, 0xFF] {
        "jpg"
    } else if bytes.len() >= 8
        && bytes[..8] == [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
    {
        "png"
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "webp"
    } else {
        return Err(AppError::BadRequest(
            "Foto absen harus berupa gambar asli JPG/PNG/WebP".into(),
        ));
    };

    let dir = PathBuf::from("backend").join("uploads");
    fs::create_dir_all(&dir).map_err(|e| AppError::Internal(e.to_string()))?;
    let filename = format!("att-{}.{}", Uuid::new_v4(), ext);
    fs::write(dir.join(&filename), &bytes).map_err(|e| AppError::Internal(e.to_string()))?;
    Ok(format!("/uploads/{}", filename))
}

fn month_label_id(ym: &str) -> String {
    let parts: Vec<&str> = ym.split('-').collect();
    if parts.len() == 2 {
        let month_name = match parts[1] {
            "01" => "Januari",
            "02" => "Februari",
            "03" => "Maret",
            "04" => "April",
            "05" => "Mei",
            "06" => "Juni",
            "07" => "Juli",
            "08" => "Agustus",
            "09" => "September",
            "10" => "Oktober",
            "11" => "November",
            "12" => "Desember",
            _ => parts[1],
        };
        return format!("{} {}", month_name, parts[0]);
    }
    ym.to_string()
}

// =============================================================================
// PUBLIC / EMPLOYEE SELF-SERVICE PORTAL (GPS + Face Attendance & Slip Gaji)
// =============================================================================

#[derive(Debug, Serialize)]
pub struct AttendanceRosterItem {
    pub id: Uuid,
    pub employee_code: String,
    pub full_name: String,
    pub position: String,
    pub shift_start: String,
    pub shift_end: String,
    pub today_status: Option<AttendanceStatus>,
    pub clock_in_at: Option<chrono::DateTime<Utc>>,
    pub clock_out_at: Option<chrono::DateTime<Utc>>,
}

#[derive(Debug, Serialize)]
pub struct AttendancePortalConfigResponse {
    pub tenant_name: String,
    pub tenant_logo_url: String,
    pub settings: AttendanceSettings,
    pub today_date: String,
    pub roster: Vec<AttendanceRosterItem>,
}

#[derive(Debug, Deserialize)]
pub struct EmployeeClockRequest {
    pub employee_id: Option<Uuid>,
    pub employee_code: Option<String>,
    pub pin: String,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub face_verified: Option<bool>,
    pub face_confidence: Option<u8>,
    pub photo_base64: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct EmployeePortalAuthRequest {
    pub employee_id: Option<Uuid>,
    pub employee_code: Option<String>,
    pub pin: String,
}

#[derive(Debug, Serialize)]
pub struct EmployeePayslipView {
    pub item: PayrollItem,
    pub run_status: PayrollStatus,
    pub period_label: String,
    pub payment_method: String,
    pub approved_by: Option<String>,
    pub paid_at: Option<chrono::DateTime<Utc>>,
    pub tenant_name: String,
    pub tenant_logo_url: String,
    pub branch_name: String,
    pub branch_address: String,
}

#[derive(Debug, Serialize)]
pub struct EmployeePortalResponse {
    pub employee: Employee,
    pub branch_name: String,
    pub tenant_name: String,
    pub tenant_logo_url: String,
    pub settings: AttendanceSettings,
    pub today_record: Option<AttendanceRecord>,
    pub recent_attendance: Vec<AttendanceRecord>,
    pub payslips: Vec<EmployeePayslipView>,
}

/// GET /attendance/config — Public config + minimal roster for Employee Mobile Portal & Kiosk
pub async fn get_attendance_config(
    State(state): State<AppState>,
) -> AppResult<Json<AttendancePortalConfigResponse>> {
    let store = state.store.read().await;
    let tenant = store
        .tenants
        .iter()
        .find(|t| t.id == TENANT_KOPI_BOTANI)
        .or_else(|| store.tenants.first())
        .cloned()
        .ok_or_else(|| AppError::NotFound("Tenant tidak ditemukan".into()))?;

    let settings = store
        .attendance_settings
        .iter()
        .find(|s| s.tenant_id == tenant.id)
        .cloned()
        .unwrap_or(AttendanceSettings {
            tenant_id: tenant.id,
            cafe_latitude: -6.5441,
            cafe_longitude: 107.4462,
            location_label: tenant.name.clone(),
            max_radius_meters: 150,
            require_gps: true,
            strict_radius_block: true,
            require_face_detection: true,
            late_tolerance_minutes: 10,
            allow_self_service_portal: true,
        });

    let today_date = Utc::now()
        .with_timezone(&wib_offset())
        .format("%Y-%m-%d")
        .to_string();

    let roster: Vec<AttendanceRosterItem> = store
        .employees
        .iter()
        .filter(|e| e.tenant_id == tenant.id && e.is_active)
        .map(|e| {
            let rec = store
                .attendance_records
                .iter()
                .find(|r| r.employee_id == e.id && r.work_date == today_date);
            AttendanceRosterItem {
                id: e.id,
                employee_code: e.employee_code.clone(),
                full_name: e.full_name.clone(),
                position: e.position.clone(),
                shift_start: e.shift_start.clone(),
                shift_end: e.shift_end.clone(),
                today_status: rec.map(|r| r.status.clone()),
                clock_in_at: rec.and_then(|r| r.clock_in_at),
                clock_out_at: rec.and_then(|r| r.clock_out_at),
            }
        })
        .collect();

    Ok(Json(AttendancePortalConfigResponse {
        tenant_name: tenant.name,
        tenant_logo_url: tenant.logo_url,
        settings,
        today_date,
        roster,
    }))
}

fn find_and_verify_employee<'a>(
    employees: &'a [Employee],
    employee_id: Option<Uuid>,
    employee_code: Option<&str>,
    pin: &str,
) -> AppResult<&'a Employee> {
    let emp = employees
        .iter()
        .find(|e| {
            e.is_active
                && (employee_id.map(|id| e.id == id).unwrap_or(false)
                    || employee_code
                        .map(|code| e.employee_code.eq_ignore_ascii_case(code.trim()))
                        .unwrap_or(false))
        })
        .ok_or_else(|| AppError::Unauthorized("Karyawan tidak ditemukan atau nonaktif".into()))?;

    if !verify_secret(pin.trim(), &emp.pin_hash) {
        return Err(AppError::Unauthorized("PIN Absen karyawan salah!".into()));
    }
    Ok(emp)
}

/// POST /attendance/my-portal — Employee login via Code/ID + PIN to see own attendance & download Slip Gaji
pub async fn get_employee_my_portal(
    State(state): State<AppState>,
    Json(payload): Json<EmployeePortalAuthRequest>,
) -> AppResult<Json<EmployeePortalResponse>> {
    let store = state.store.read().await;
    let emp = find_and_verify_employee(
        &store.employees,
        payload.employee_id,
        payload.employee_code.as_deref(),
        &payload.pin,
    )?
    .clone();

    let tenant = store
        .tenants
        .iter()
        .find(|t| t.id == emp.tenant_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Tenant tidak ditemukan".into()))?;
    let branch = store
        .branches
        .iter()
        .find(|b| b.id == emp.branch_id)
        .cloned();
    let branch_name = branch
        .as_ref()
        .map(|b| b.name.clone())
        .unwrap_or_else(|| tenant.name.clone());
    let branch_address = branch
        .as_ref()
        .map(|b| b.address.clone())
        .unwrap_or_default();

    let settings = store
        .attendance_settings
        .iter()
        .find(|s| s.tenant_id == emp.tenant_id)
        .cloned()
        .unwrap_or(AttendanceSettings {
            tenant_id: emp.tenant_id,
            cafe_latitude: -6.5441,
            cafe_longitude: 107.4462,
            location_label: tenant.name.clone(),
            max_radius_meters: 150,
            require_gps: true,
            strict_radius_block: true,
            require_face_detection: true,
            late_tolerance_minutes: 10,
            allow_self_service_portal: true,
        });

    let today_date = Utc::now()
        .with_timezone(&wib_offset())
        .format("%Y-%m-%d")
        .to_string();

    let mut recent_attendance: Vec<AttendanceRecord> = store
        .attendance_records
        .iter()
        .filter(|r| r.employee_id == emp.id)
        .cloned()
        .collect();
    recent_attendance.sort_by(|a, b| b.work_date.cmp(&a.work_date));
    let today_record = recent_attendance
        .iter()
        .find(|r| r.work_date == today_date)
        .cloned();
    recent_attendance.truncate(31);

    let mut payslips: Vec<EmployeePayslipView> = store
        .payroll_items
        .iter()
        .filter(|pi| pi.employee_id == emp.id)
        .filter_map(|pi| {
            let run = store
                .payroll_runs
                .iter()
                .find(|r| r.id == pi.payroll_run_id)?;
            Some(EmployeePayslipView {
                item: pi.clone(),
                run_status: run.status.clone(),
                period_label: run.period_label.clone(),
                payment_method: run.payment_method.clone(),
                approved_by: run.approved_by.clone(),
                paid_at: run.paid_at,
                tenant_name: tenant.name.clone(),
                tenant_logo_url: tenant.logo_url.clone(),
                branch_name: branch_name.clone(),
                branch_address: branch_address.clone(),
            })
        })
        .collect();
    payslips.sort_by(|a, b| b.item.period_month.cmp(&a.item.period_month));

    Ok(Json(EmployeePortalResponse {
        employee: emp,
        branch_name,
        tenant_name: tenant.name,
        tenant_logo_url: tenant.logo_url,
        settings,
        today_record,
        recent_attendance,
        payslips,
    }))
}

/// POST /attendance/clock-in — Employee Check-In with Server-Side GPS Geofence & Face Verification
pub async fn employee_clock_in(
    State(state): State<AppState>,
    Json(payload): Json<EmployeeClockRequest>,
) -> AppResult<Json<AttendanceRecord>> {
    let mut store = state.store.write().await;
    let emp = find_and_verify_employee(
        &store.employees,
        payload.employee_id,
        payload.employee_code.as_deref(),
        &payload.pin,
    )?
    .clone();

    let settings = store
        .attendance_settings
        .iter()
        .find(|s| s.tenant_id == emp.tenant_id)
        .cloned()
        .unwrap_or(AttendanceSettings {
            tenant_id: emp.tenant_id,
            cafe_latitude: -6.5441,
            cafe_longitude: 107.4462,
            location_label: "Lokasi Kafe".into(),
            max_radius_meters: 150,
            require_gps: true,
            strict_radius_block: true,
            require_face_detection: true,
            late_tolerance_minutes: 10,
            allow_self_service_portal: true,
        });

    if !settings.allow_self_service_portal {
        return Err(AppError::Forbidden(
            "Absensi mandiri karyawan sedang dinonaktifkan oleh Owner.".into(),
        ));
    }

    let now_utc = Utc::now();
    let now_wib = now_utc.with_timezone(&wib_offset());
    let today_date = now_wib.format("%Y-%m-%d").to_string();

    if store
        .attendance_records
        .iter()
        .any(|r| r.employee_id == emp.id && r.work_date == today_date && r.clock_in_at.is_some())
    {
        return Err(AppError::Conflict(
            "Anda sudah melakukan Absen Masuk hari ini!".into(),
        ));
    }

    // 1. Validate GPS Geofencing
    let mut distance_m: Option<i32> = None;
    let mut out_of_radius = false;
    if settings.require_gps {
        let (lat, lng) = match (payload.latitude, payload.longitude) {
            (Some(la), Some(ln)) if la.is_finite() && ln.is_finite() => (la, ln),
            _ => {
                return Err(AppError::BadRequest(
                    "Lokasi GPS wajib diaktifkan di ponsel Anda untuk melakukan Absen Masuk!".into(),
                ));
            }
        };
        let dist = haversine_meters(lat, lng, settings.cafe_latitude, settings.cafe_longitude)
            .round() as i32;
        distance_m = Some(dist);
        if dist > settings.max_radius_meters {
            out_of_radius = true;
            if settings.strict_radius_block {
                return Err(AppError::BadRequest(format!(
                    "Absen ditolak: jarak Anda {} meter dari kafe (batas maksimal {} meter). Harap berada di area kafe.",
                    dist, settings.max_radius_meters
                )));
            }
        }
    } else if let (Some(la), Some(ln)) = (payload.latitude, payload.longitude) {
        let dist = haversine_meters(la, ln, settings.cafe_latitude, settings.cafe_longitude)
            .round() as i32;
        distance_m = Some(dist);
        out_of_radius = dist > settings.max_radius_meters;
    }

    // 2. Validate Face Detection & Selfie Photo
    let face_verified = payload.face_verified.unwrap_or(false);
    let face_confidence = payload.face_confidence.unwrap_or(0).min(100);
    if settings.require_face_detection && !face_verified {
        return Err(AppError::BadRequest(
            "Verifikasi wajah (Face Detection) belum terdeteksi! Arahkan wajah Anda ke kamera depan lalu coba lagi.".into(),
        ));
    }

    let photo_url = if let Some(ref b64) = payload.photo_base64 {
        if !b64.trim().is_empty() {
            Some(save_attendance_photo(b64)?)
        } else {
            None
        }
    } else {
        None
    };

    // 3. Calculate lateness against scheduled shift_start + tolerance
    let now_mins = (now_wib.hour() as i32) * 60 + (now_wib.minute() as i32);
    let shift_start_mins = parse_hhmm_minutes(&emp.shift_start).unwrap_or(9 * 60);
    let late_minutes = (now_mins - (shift_start_mins + settings.late_tolerance_minutes)).max(0);
    let status = if late_minutes > 0 {
        AttendanceStatus::Late
    } else {
        AttendanceStatus::Present
    };

    let record = AttendanceRecord {
        id: Uuid::new_v4(),
        tenant_id: emp.tenant_id,
        branch_id: emp.branch_id,
        employee_id: emp.id,
        employee_name: emp.full_name.clone(),
        employee_code: emp.employee_code.clone(),
        position: emp.position.clone(),
        work_date: today_date,
        status,
        clock_in_at: Some(now_utc),
        clock_out_at: None,
        late_minutes,
        work_minutes: 0,
        overtime_minutes: 0,
        clock_in_lat: payload.latitude,
        clock_in_lng: payload.longitude,
        clock_in_distance_m: distance_m,
        clock_in_photo_url: photo_url,
        clock_out_lat: None,
        clock_out_lng: None,
        clock_out_distance_m: None,
        clock_out_photo_url: None,
        face_verified,
        face_confidence,
        out_of_radius,
        notes: payload.notes.filter(|s| !s.trim().is_empty()),
        verified_by: Some(format!(
            "{}{}",
            if distance_m.is_some() { "GPS" } else { "Manual" },
            if face_verified { " + FaceAI" } else { "" }
        )),
        created_at: now_utc,
    };

    store.attendance_records.push(record.clone());
    Ok(Json(record))
}

/// POST /attendance/clock-out — Employee Check-Out with automatic work & overtime calculation
pub async fn employee_clock_out(
    State(state): State<AppState>,
    Json(payload): Json<EmployeeClockRequest>,
) -> AppResult<Json<AttendanceRecord>> {
    let mut store = state.store.write().await;
    let emp = find_and_verify_employee(
        &store.employees,
        payload.employee_id,
        payload.employee_code.as_deref(),
        &payload.pin,
    )?
    .clone();

    let settings = store
        .attendance_settings
        .iter()
        .find(|s| s.tenant_id == emp.tenant_id)
        .cloned()
        .unwrap_or(AttendanceSettings {
            tenant_id: emp.tenant_id,
            cafe_latitude: -6.5441,
            cafe_longitude: 107.4462,
            location_label: "Lokasi Kafe".into(),
            max_radius_meters: 150,
            require_gps: true,
            strict_radius_block: true,
            require_face_detection: true,
            late_tolerance_minutes: 10,
            allow_self_service_portal: true,
        });

    let now_utc = Utc::now();
    let now_wib = now_utc.with_timezone(&wib_offset());
    let today_date = now_wib.format("%Y-%m-%d").to_string();

    let rec_idx = store
        .attendance_records
        .iter()
        .position(|r| r.employee_id == emp.id && r.work_date == today_date && r.clock_in_at.is_some())
        .ok_or_else(|| {
            AppError::BadRequest("Anda belum melakukan Absen Masuk hari ini!".into())
        })?;

    if store.attendance_records[rec_idx].clock_out_at.is_some() {
        return Err(AppError::Conflict(
            "Anda sudah melakukan Absen Pulang hari ini!".into(),
        ));
    }

    let mut distance_m: Option<i32> = None;
    if settings.require_gps {
        let (lat, lng) = match (payload.latitude, payload.longitude) {
            (Some(la), Some(ln)) if la.is_finite() && ln.is_finite() => (la, ln),
            _ => {
                return Err(AppError::BadRequest(
                    "Lokasi GPS wajib diaktifkan untuk Absen Pulang!".into(),
                ));
            }
        };
        let dist = haversine_meters(lat, lng, settings.cafe_latitude, settings.cafe_longitude)
            .round() as i32;
        distance_m = Some(dist);
        if dist > settings.max_radius_meters && settings.strict_radius_block {
            return Err(AppError::BadRequest(format!(
                "Absen Pulang ditolak: jarak Anda {} meter dari kafe (batas {} meter).",
                dist, settings.max_radius_meters
            )));
        }
    }

    if settings.require_face_detection && !payload.face_verified.unwrap_or(false) {
        return Err(AppError::BadRequest(
            "Verifikasi wajah (Face Detection) wajib aktif saat Absen Pulang!".into(),
        ));
    }

    let photo_url = if let Some(ref b64) = payload.photo_base64 {
        if !b64.trim().is_empty() {
            Some(save_attendance_photo(b64)?)
        } else {
            None
        }
    } else {
        None
    };

    let clock_in = store.attendance_records[rec_idx]
        .clock_in_at
        .unwrap_or(now_utc);
    let work_minutes = ((now_utc - clock_in).num_minutes()).max(0) as i32;

    let scheduled_mins = match (
        parse_hhmm_minutes(&emp.shift_start),
        parse_hhmm_minutes(&emp.shift_end),
    ) {
        (Some(s), Some(e)) if e > s => e - s,
        _ => 8 * 60,
    };
    let overtime_minutes = (work_minutes - scheduled_mins).max(0);

    let rec = &mut store.attendance_records[rec_idx];
    rec.clock_out_at = Some(now_utc);
    rec.work_minutes = work_minutes;
    rec.overtime_minutes = overtime_minutes;
    rec.clock_out_lat = payload.latitude;
    rec.clock_out_lng = payload.longitude;
    rec.clock_out_distance_m = distance_m;
    if photo_url.is_some() {
        rec.clock_out_photo_url = photo_url;
    }

    Ok(Json(rec.clone()))
}

// =============================================================================
// ADMIN HR: EMPLOYEES, ATTENDANCE SETTINGS & MANUAL CORRECTION
// =============================================================================

#[derive(Debug, Deserialize)]
pub struct CreateEmployeeRequest {
    pub branch_id: Option<Uuid>,
    pub full_name: String,
    pub position: String,
    pub employment_status: Option<String>,
    pub phone: Option<String>,
    pub bank_name: Option<String>,
    pub bank_account: Option<String>,
    pub join_date: Option<String>,
    pub salary_type: SalaryType,
    pub base_salary: i64,
    pub daily_allowance: Option<i64>,
    pub overtime_rate_per_hour: Option<i64>,
    pub late_penalty: Option<i64>,
    pub shift_start: Option<String>,
    pub shift_end: Option<String>,
    pub pin: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateEmployeeRequest {
    pub branch_id: Option<Uuid>,
    pub full_name: Option<String>,
    pub position: Option<String>,
    pub employment_status: Option<String>,
    pub phone: Option<String>,
    pub bank_name: Option<String>,
    pub bank_account: Option<String>,
    pub join_date: Option<String>,
    pub salary_type: Option<SalaryType>,
    pub base_salary: Option<i64>,
    pub daily_allowance: Option<i64>,
    pub overtime_rate_per_hour: Option<i64>,
    pub late_penalty: Option<i64>,
    pub shift_start: Option<String>,
    pub shift_end: Option<String>,
    pub new_pin: Option<String>,
    pub is_active: Option<bool>,
}

/// GET /admin/employees
pub async fn list_admin_employees(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<Employee>>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;
    let store = state.store.read().await;
    let mut list: Vec<Employee> = store
        .employees
        .iter()
        .filter(|e| e.tenant_id == tenant_id)
        .cloned()
        .collect();
    list.sort_by(|a, b| a.employee_code.cmp(&b.employee_code));
    Ok(Json(list))
}

/// POST /admin/employees
pub async fn create_admin_employee(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<CreateEmployeeRequest>,
) -> AppResult<Json<Employee>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    if payload.full_name.trim().is_empty() {
        return Err(AppError::BadRequest("Nama karyawan wajib diisi".into()));
    }
    if payload.pin.trim().len() < 4 {
        return Err(AppError::BadRequest("PIN absen minimal 4 digit".into()));
    }

    let mut store = state.store.write().await;
    let branch_id = payload
        .branch_id
        .or_else(|| {
            store
                .branches
                .iter()
                .find(|b| b.tenant_id == tenant_id)
                .map(|b| b.id)
        })
        .ok_or_else(|| AppError::BadRequest("Cabang tidak ditemukan".into()))?;

    let seq = store
        .employees
        .iter()
        .filter(|e| e.tenant_id == tenant_id)
        .count()
        + 1;
    let emp_code = format!("EMP-{:03}", seq);
    let today = Utc::now()
        .with_timezone(&wib_offset())
        .format("%Y-%m-%d")
        .to_string();

    let emp = Employee {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id,
        user_id: None,
        employee_code: emp_code,
        full_name: payload.full_name.trim().to_string(),
        position: payload.position.trim().to_string(),
        employment_status: payload
            .employment_status
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Tetap".into()),
        phone: payload.phone.unwrap_or_default().trim().to_string(),
        bank_name: payload.bank_name.unwrap_or_else(|| "BCA".into()).trim().to_string(),
        bank_account: payload.bank_account.unwrap_or_default().trim().to_string(),
        join_date: payload
            .join_date
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(today),
        salary_type: payload.salary_type,
        base_salary: payload.base_salary.max(0),
        daily_allowance: payload.daily_allowance.unwrap_or(25_000).max(0),
        overtime_rate_per_hour: payload.overtime_rate_per_hour.unwrap_or(20_000).max(0),
        late_penalty: payload.late_penalty.unwrap_or(15_000).max(0),
        shift_start: payload
            .shift_start
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "09:00".into()),
        shift_end: payload
            .shift_end
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "18:00".into()),
        pin_hash: hash_secret(payload.pin.trim(), &Uuid::new_v4().to_string()),
        is_active: true,
        created_at: Utc::now(),
    };

    store.employees.push(emp.clone());
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: Some(branch_id),
        actor_name: claims.full_name,
        action: "employee_created".into(),
        entity_type: "employee".into(),
        entity_id: Some(emp.id),
        details: format!(
            "Karyawan baru {} ({} • {}) ditambahkan",
            emp.full_name, emp.employee_code, emp.position
        ),
        created_at: Utc::now(),
    });

    Ok(Json(emp))
}

/// PATCH /admin/employees/{id}
pub async fn update_admin_employee(
    claims: Claims,
    Path(emp_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpdateEmployeeRequest>,
) -> AppResult<Json<Employee>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let mut store = state.store.write().await;
    let idx = store
        .employees
        .iter()
        .position(|e| e.id == emp_id)
        .ok_or_else(|| AppError::NotFound("Karyawan tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.employees[idx].tenant_id)?;

    {
        let emp = &mut store.employees[idx];
        if let Some(v) = payload.branch_id {
            emp.branch_id = v;
        }
        if let Some(v) = payload.full_name {
            if !v.trim().is_empty() {
                emp.full_name = v.trim().to_string();
            }
        }
        if let Some(v) = payload.position {
            if !v.trim().is_empty() {
                emp.position = v.trim().to_string();
            }
        }
        if let Some(v) = payload.employment_status {
            emp.employment_status = v.trim().to_string();
        }
        if let Some(v) = payload.phone {
            emp.phone = v.trim().to_string();
        }
        if let Some(v) = payload.bank_name {
            emp.bank_name = v.trim().to_string();
        }
        if let Some(v) = payload.bank_account {
            emp.bank_account = v.trim().to_string();
        }
        if let Some(v) = payload.join_date {
            emp.join_date = v.trim().to_string();
        }
        if let Some(v) = payload.salary_type {
            emp.salary_type = v;
        }
        if let Some(v) = payload.base_salary {
            emp.base_salary = v.max(0);
        }
        if let Some(v) = payload.daily_allowance {
            emp.daily_allowance = v.max(0);
        }
        if let Some(v) = payload.overtime_rate_per_hour {
            emp.overtime_rate_per_hour = v.max(0);
        }
        if let Some(v) = payload.late_penalty {
            emp.late_penalty = v.max(0);
        }
        if let Some(v) = payload.shift_start {
            emp.shift_start = v.trim().to_string();
        }
        if let Some(v) = payload.shift_end {
            emp.shift_end = v.trim().to_string();
        }
        if let Some(v) = payload.new_pin {
            if v.trim().len() >= 4 {
                emp.pin_hash = hash_secret(v.trim(), &Uuid::new_v4().to_string());
            }
        }
        if let Some(v) = payload.is_active {
            emp.is_active = v;
        }
    }

    let updated = store.employees[idx].clone();
    Ok(Json(updated))
}

/// DELETE /admin/employees/{id}
pub async fn delete_admin_employee(
    claims: Claims,
    Path(emp_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<serde_json::Value>> {
    ensure_roles(&claims, &[RoleCode::Owner])?;
    let mut store = state.store.write().await;
    let idx = store
        .employees
        .iter()
        .position(|e| e.id == emp_id)
        .ok_or_else(|| AppError::NotFound("Karyawan tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.employees[idx].tenant_id)?;
    let removed = store.employees.remove(idx);
    Ok(Json(serde_json::json!({ "ok": true, "deleted_id": removed.id })))
}

#[derive(Debug, Deserialize)]
pub struct UpdateAttendanceSettingsRequest {
    pub cafe_latitude: Option<f64>,
    pub cafe_longitude: Option<f64>,
    pub location_label: Option<String>,
    pub max_radius_meters: Option<i32>,
    pub require_gps: Option<bool>,
    pub strict_radius_block: Option<bool>,
    pub require_face_detection: Option<bool>,
    pub late_tolerance_minutes: Option<i32>,
    pub allow_self_service_portal: Option<bool>,
}

/// GET /admin/attendance/settings
pub async fn get_admin_attendance_settings(
    claims: Claims,
    State(state): State<AppState>,
) -> AppResult<Json<AttendanceSettings>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;
    let store = state.store.read().await;
    let cfg = store
        .attendance_settings
        .iter()
        .find(|s| s.tenant_id == tenant_id)
        .cloned()
        .unwrap_or(AttendanceSettings {
            tenant_id,
            cafe_latitude: -6.5441,
            cafe_longitude: 107.4462,
            location_label: "Lokasi Utama Kafe".into(),
            max_radius_meters: 150,
            require_gps: true,
            strict_radius_block: true,
            require_face_detection: true,
            late_tolerance_minutes: 10,
            allow_self_service_portal: true,
        });
    Ok(Json(cfg))
}

/// PATCH /admin/attendance/settings — Configure GPS Coordinates, Radius & Face Detection policy
pub async fn update_admin_attendance_settings(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<UpdateAttendanceSettingsRequest>,
) -> AppResult<Json<AttendanceSettings>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;
    let mut store = state.store.write().await;

    let idx = if let Some(pos) = store
        .attendance_settings
        .iter()
        .position(|s| s.tenant_id == tenant_id)
    {
        pos
    } else {
        store.attendance_settings.push(AttendanceSettings {
            tenant_id,
            cafe_latitude: -6.5441,
            cafe_longitude: 107.4462,
            location_label: "Lokasi Utama Kafe".into(),
            max_radius_meters: 150,
            require_gps: true,
            strict_radius_block: true,
            require_face_detection: true,
            late_tolerance_minutes: 10,
            allow_self_service_portal: true,
        });
        store.attendance_settings.len() - 1
    };

    {
        let cfg = &mut store.attendance_settings[idx];
        if let Some(v) = payload.cafe_latitude {
            if (-90.0..=90.0).contains(&v) {
                cfg.cafe_latitude = v;
            }
        }
        if let Some(v) = payload.cafe_longitude {
            if (-180.0..=180.0).contains(&v) {
                cfg.cafe_longitude = v;
            }
        }
        if let Some(v) = payload.location_label {
            cfg.location_label = v.trim().to_string();
        }
        if let Some(v) = payload.max_radius_meters {
            cfg.max_radius_meters = v.clamp(20, 5000);
        }
        if let Some(v) = payload.require_gps {
            cfg.require_gps = v;
        }
        if let Some(v) = payload.strict_radius_block {
            cfg.strict_radius_block = v;
        }
        if let Some(v) = payload.require_face_detection {
            cfg.require_face_detection = v;
        }
        if let Some(v) = payload.late_tolerance_minutes {
            cfg.late_tolerance_minutes = v.clamp(0, 120);
        }
        if let Some(v) = payload.allow_self_service_portal {
            cfg.allow_self_service_portal = v;
        }
    }

    let updated = store.attendance_settings[idx].clone();
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "attendance_settings_updated".into(),
        entity_type: "settings".into(),
        entity_id: None,
        details: format!(
            "Pengaturan Absen GPS ({:.5}, {:.5} • radius {}m) & FaceDetection={} diperbarui",
            updated.cafe_latitude,
            updated.cafe_longitude,
            updated.max_radius_meters,
            updated.require_face_detection
        ),
        created_at: Utc::now(),
    });

    Ok(Json(updated))
}

#[derive(Debug, Deserialize)]
pub struct AttendanceListQuery {
    pub month: Option<String>, // YYYY-MM
    pub employee_id: Option<Uuid>,
}

/// GET /admin/attendance
pub async fn list_admin_attendance(
    claims: Claims,
    Query(query): Query<AttendanceListQuery>,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<AttendanceRecord>>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;
    let store = state.store.read().await;
    let mut rows: Vec<AttendanceRecord> = store
        .attendance_records
        .iter()
        .filter(|r| r.tenant_id == tenant_id)
        .filter(|r| {
            query
                .month
                .as_deref()
                .map(|m| r.work_date.starts_with(m))
                .unwrap_or(true)
        })
        .filter(|r| {
            query
                .employee_id
                .map(|eid| r.employee_id == eid)
                .unwrap_or(true)
        })
        .cloned()
        .collect();
    rows.sort_by(|a, b| {
        b.work_date
            .cmp(&a.work_date)
            .then_with(|| b.created_at.cmp(&a.created_at))
    });
    Ok(Json(rows))
}

#[derive(Debug, Deserialize)]
pub struct ManualAttendanceRequest {
    pub employee_id: Uuid,
    pub work_date: String, // YYYY-MM-DD
    pub status: AttendanceStatus,
    pub late_minutes: Option<i32>,
    pub work_minutes: Option<i32>,
    pub overtime_minutes: Option<i32>,
    pub notes: Option<String>,
}

/// POST /admin/attendance/manual — Record Izin / Sakit / Cuti / Alpha or manual correction
pub async fn record_manual_attendance(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<ManualAttendanceRequest>,
) -> AppResult<Json<AttendanceRecord>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;
    let mut store = state.store.write().await;

    let emp = store
        .employees
        .iter()
        .find(|e| e.id == payload.employee_id && e.tenant_id == tenant_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Karyawan tidak ditemukan".into()))?;

    let now = Utc::now();
    let rec = AttendanceRecord {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: emp.branch_id,
        employee_id: emp.id,
        employee_name: emp.full_name.clone(),
        employee_code: emp.employee_code.clone(),
        position: emp.position.clone(),
        work_date: payload.work_date.trim().to_string(),
        status: payload.status.clone(),
        clock_in_at: if matches!(payload.status, AttendanceStatus::Present | AttendanceStatus::Late) {
            Some(now)
        } else {
            None
        },
        clock_out_at: if matches!(payload.status, AttendanceStatus::Present | AttendanceStatus::Late) {
            Some(now)
        } else {
            None
        },
        late_minutes: payload.late_minutes.unwrap_or(0).max(0),
        work_minutes: payload
            .work_minutes
            .unwrap_or(if matches!(payload.status, AttendanceStatus::Present | AttendanceStatus::Late) {
                480
            } else {
                0
            })
            .max(0),
        overtime_minutes: payload.overtime_minutes.unwrap_or(0).max(0),
        clock_in_lat: None,
        clock_in_lng: None,
        clock_in_distance_m: None,
        clock_in_photo_url: None,
        clock_out_lat: None,
        clock_out_lng: None,
        clock_out_distance_m: None,
        clock_out_photo_url: None,
        face_verified: false,
        face_confidence: 0,
        out_of_radius: false,
        notes: payload.notes,
        verified_by: Some(format!("Manual: {}", claims.full_name)),
        created_at: now,
    };

    // Replace existing record on same employee+date if present
    store
        .attendance_records
        .retain(|r| !(r.employee_id == emp.id && r.work_date == rec.work_date));
    store.attendance_records.push(rec.clone());
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: Some(emp.branch_id),
        actor_name: claims.full_name,
        action: "attendance_manual".into(),
        entity_type: "attendance".into(),
        entity_id: Some(rec.id),
        details: format!(
            "Absen manual {} ({}) tanggal {} -> {:?}",
            emp.full_name, emp.employee_code, rec.work_date, rec.status
        ),
        created_at: now,
    });

    Ok(Json(rec))
}

// =============================================================================
// ADMIN PAYROLL & SLIP GAJI ENGINE
// =============================================================================

#[derive(Debug, Deserialize)]
pub struct PayrollQuery {
    pub month: Option<String>, // YYYY-MM
}

#[derive(Debug, Serialize)]
pub struct PayrollOverviewResponse {
    pub tenant_name: String,
    pub tenant_logo_url: String,
    pub runs: Vec<PayrollRun>,
    pub items: Vec<PayrollItem>,
}

#[derive(Debug, Deserialize)]
pub struct GeneratePayrollRequest {
    pub period_month: String, // YYYY-MM
    pub branch_id: Option<Uuid>,
    pub payment_method: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePayrollItemRequest {
    pub bonus_pay: Option<i64>,
    pub cash_advance_deduction: Option<i64>,
    pub other_deduction: Option<i64>,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePayrollStatusRequest {
    pub status: PayrollStatus,
    pub payment_method: Option<String>,
}

/// GET /admin/payroll
pub async fn get_admin_payroll(
    claims: Claims,
    Query(query): Query<PayrollQuery>,
    State(state): State<AppState>,
) -> AppResult<Json<PayrollOverviewResponse>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;
    let store = state.store.read().await;
    let tenant = store.tenants.iter().find(|t| t.id == tenant_id);
    let tenant_name = tenant
        .map(|t| t.name.clone())
        .unwrap_or_else(|| "Kafe CMS".into());
    let tenant_logo_url = tenant.map(|t| t.logo_url.clone()).unwrap_or_default();

    let mut runs: Vec<PayrollRun> = store
        .payroll_runs
        .iter()
        .filter(|r| r.tenant_id == tenant_id)
        .filter(|r| {
            query
                .month
                .as_deref()
                .map(|m| r.period_month == m)
                .unwrap_or(true)
        })
        .cloned()
        .collect();
    runs.sort_by(|a, b| b.period_month.cmp(&a.period_month));

    let run_ids: Vec<Uuid> = runs.iter().map(|r| r.id).collect();
    let items: Vec<PayrollItem> = store
        .payroll_items
        .iter()
        .filter(|i| i.tenant_id == tenant_id && run_ids.contains(&i.payroll_run_id))
        .cloned()
        .collect();

    Ok(Json(PayrollOverviewResponse {
        tenant_name,
        tenant_logo_url,
        runs,
        items,
    }))
}

/// POST /admin/payroll/generate — Automatically calculate payroll for all active employees from attendance records
pub async fn generate_admin_payroll(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<GeneratePayrollRequest>,
) -> AppResult<Json<PayrollOverviewResponse>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;
    let period_month = payload.period_month.trim().to_string();
    if period_month.len() != 7 || !period_month.contains('-') {
        return Err(AppError::BadRequest(
            "Format bulan payroll harus YYYY-MM (contoh: 2026-12)".into(),
        ));
    }

    let mut store = state.store.write().await;

    // Prevent overwriting an already PAID run
    if let Some(existing) = store
        .payroll_runs
        .iter()
        .find(|r| r.tenant_id == tenant_id && r.period_month == period_month)
    {
        if existing.status == PayrollStatus::Paid {
            return Err(AppError::Conflict(format!(
                "Payroll periode {} sudah berstatus LUNAS (Paid) dan terkunci.",
                period_month
            )));
        }
    }

    // Remove previous Draft/Approved run for same month to cleanly regenerate
    let old_run_ids: Vec<Uuid> = store
        .payroll_runs
        .iter()
        .filter(|r| r.tenant_id == tenant_id && r.period_month == period_month)
        .map(|r| r.id)
        .collect();
    store
        .payroll_runs
        .retain(|r| !old_run_ids.contains(&r.id));
    store
        .payroll_items
        .retain(|i| !old_run_ids.contains(&i.payroll_run_id));

    let run_id = Uuid::new_v4();
    let active_employees: Vec<Employee> = store
        .employees
        .iter()
        .filter(|e| e.tenant_id == tenant_id && e.is_active)
        .filter(|e| payload.branch_id.map(|bid| e.branch_id == bid).unwrap_or(true))
        .cloned()
        .collect();

    let mut generated_items: Vec<PayrollItem> = Vec::with_capacity(active_employees.len());
    for emp in active_employees {
        let emp_att: Vec<&AttendanceRecord> = store
            .attendance_records
            .iter()
            .filter(|r| r.employee_id == emp.id && r.work_date.starts_with(&period_month))
            .collect();

        let present_days = emp_att
            .iter()
            .filter(|r| {
                matches!(
                    r.status,
                    AttendanceStatus::Present | AttendanceStatus::Late
                )
            })
            .count() as i32;
        let late_count = emp_att
            .iter()
            .filter(|r| r.status == AttendanceStatus::Late || r.late_minutes > 0)
            .count() as i32;
        let absent_days = emp_att
            .iter()
            .filter(|r| r.status == AttendanceStatus::Absent)
            .count() as i32;
        let total_work_mins: i32 = emp_att.iter().map(|r| r.work_minutes).sum();
        let total_ot_mins: i32 = emp_att.iter().map(|r| r.overtime_minutes).sum();
        let total_work_hours = ((total_work_mins as f64 / 60.0) * 10.0).round() / 10.0;
        let overtime_hours = ((total_ot_mins as f64 / 60.0) * 10.0).round() / 10.0;

        let base_pay = match emp.salary_type {
            SalaryType::Monthly => emp.base_salary,
            SalaryType::Daily => emp.base_salary * (present_days as i64),
            SalaryType::Hourly => (emp.base_salary as f64 * total_work_hours).round() as i64,
        };
        let allowance_pay = emp.daily_allowance * (present_days as i64);
        let overtime_pay = (emp.overtime_rate_per_hour as f64 * overtime_hours).round() as i64;
        let late_deduction = emp.late_penalty * (late_count as i64);
        let absent_deduction = if emp.salary_type == SalaryType::Monthly {
            (emp.base_salary / 26) * (absent_days as i64)
        } else {
            0
        };

        let gross_pay = base_pay + allowance_pay + overtime_pay;
        let total_deductions = late_deduction + absent_deduction;
        let net_pay = (gross_pay - total_deductions).max(0);

        generated_items.push(PayrollItem {
            id: Uuid::new_v4(),
            payroll_run_id: run_id,
            tenant_id,
            branch_id: emp.branch_id,
            employee_id: emp.id,
            employee_code: emp.employee_code,
            employee_name: emp.full_name,
            position: emp.position,
            bank_name: emp.bank_name,
            bank_account: emp.bank_account,
            phone: emp.phone,
            salary_type: emp.salary_type,
            period_month: period_month.clone(),
            present_days,
            late_count,
            absent_days,
            total_work_hours,
            overtime_hours,
            base_pay,
            allowance_pay,
            overtime_pay,
            bonus_pay: 0,
            late_deduction,
            absent_deduction,
            cash_advance_deduction: 0,
            other_deduction: 0,
            gross_pay,
            total_deductions,
            net_pay,
            notes: format!(
                "Hitung otomatis dari absensi {} ({} hari hadir, {:.1} jam lembur)",
                month_label_id(&period_month),
                present_days,
                overtime_hours
            ),
        });
    }

    let run = PayrollRun {
        id: run_id,
        tenant_id,
        branch_id: payload.branch_id,
        period_month: period_month.clone(),
        period_label: month_label_id(&period_month),
        status: PayrollStatus::Draft,
        total_employees: generated_items.len(),
        total_gross_pay: generated_items.iter().map(|i| i.gross_pay).sum(),
        total_deductions: generated_items.iter().map(|i| i.total_deductions).sum(),
        total_net_pay: generated_items.iter().map(|i| i.net_pay).sum(),
        payment_method: payload
            .payment_method
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Transfer Bank".into()),
        approved_by: None,
        paid_at: None,
        created_by: claims.full_name.clone(),
        created_at: Utc::now(),
    };

    store.payroll_runs.push(run.clone());
    store.payroll_items.extend(generated_items.clone());
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: payload.branch_id,
        actor_name: claims.full_name,
        action: "payroll_generated".into(),
        entity_type: "payroll".into(),
        entity_id: Some(run.id),
        details: format!(
            "Payroll {} dibuat untuk {} karyawan (Total bersih Rp{})",
            run.period_label, run.total_employees, run.total_net_pay
        ),
        created_at: Utc::now(),
    });

    let tenant = store.tenants.iter().find(|t| t.id == tenant_id);
    let tenant_name = tenant
        .map(|t| t.name.clone())
        .unwrap_or_else(|| "Kafe CMS".into());
    let tenant_logo_url = tenant.map(|t| t.logo_url.clone()).unwrap_or_default();

    Ok(Json(PayrollOverviewResponse {
        tenant_name,
        tenant_logo_url,
        runs: vec![run],
        items: generated_items,
    }))
}

/// PATCH /admin/payroll/items/{item_id} — Edit bonus, kasbon, other deductions & auto-recalculate run totals
pub async fn update_admin_payroll_item(
    claims: Claims,
    Path(item_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpdatePayrollItemRequest>,
) -> AppResult<Json<PayrollItem>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let mut store = state.store.write().await;

    let idx = store
        .payroll_items
        .iter()
        .position(|i| i.id == item_id)
        .ok_or_else(|| AppError::NotFound("Item slip gaji tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.payroll_items[idx].tenant_id)?;

    let run_id = store.payroll_items[idx].payroll_run_id;
    {
        let it = &mut store.payroll_items[idx];
        if let Some(v) = payload.bonus_pay {
            it.bonus_pay = v.max(0);
        }
        if let Some(v) = payload.cash_advance_deduction {
            it.cash_advance_deduction = v.max(0);
        }
        if let Some(v) = payload.other_deduction {
            it.other_deduction = v.max(0);
        }
        if let Some(v) = payload.notes {
            it.notes = v.trim().to_string();
        }
        it.gross_pay = it.base_pay + it.allowance_pay + it.overtime_pay + it.bonus_pay;
        it.total_deductions =
            it.late_deduction + it.absent_deduction + it.cash_advance_deduction + it.other_deduction;
        it.net_pay = (it.gross_pay - it.total_deductions).max(0);
    }

    let updated = store.payroll_items[idx].clone();

    // Sync parent PayrollRun totals
    let sum_gross: i64 = store
        .payroll_items
        .iter()
        .filter(|i| i.payroll_run_id == run_id)
        .map(|i| i.gross_pay)
        .sum();
    let sum_ded: i64 = store
        .payroll_items
        .iter()
        .filter(|i| i.payroll_run_id == run_id)
        .map(|i| i.total_deductions)
        .sum();
    let sum_net: i64 = store
        .payroll_items
        .iter()
        .filter(|i| i.payroll_run_id == run_id)
        .map(|i| i.net_pay)
        .sum();

    if let Some(run) = store.payroll_runs.iter_mut().find(|r| r.id == run_id) {
        run.total_gross_pay = sum_gross;
        run.total_deductions = sum_ded;
        run.total_net_pay = sum_net;
    }

    Ok(Json(updated))
}

/// POST /admin/payroll/{run_id}/status — Approve or Mark Paid (automatically included in Financial Report P&L!)
pub async fn update_admin_payroll_status(
    claims: Claims,
    Path(run_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpdatePayrollStatusRequest>,
) -> AppResult<Json<PayrollRun>> {
    ensure_roles(&claims, &[RoleCode::Owner])?;
    let mut store = state.store.write().await;

    let idx = store
        .payroll_runs
        .iter()
        .position(|r| r.id == run_id)
        .ok_or_else(|| AppError::NotFound("Periode payroll tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.payroll_runs[idx].tenant_id)?;

    {
        let run = &mut store.payroll_runs[idx];
        run.status = payload.status.clone();
        if let Some(pm) = payload.payment_method {
            if !pm.trim().is_empty() {
                run.payment_method = pm.trim().to_string();
            }
        }
        match payload.status {
            PayrollStatus::Approved => {
                run.approved_by = Some(claims.full_name.clone());
            }
            PayrollStatus::Paid => {
                if run.approved_by.is_none() {
                    run.approved_by = Some(claims.full_name.clone());
                }
                run.paid_at = Some(Utc::now());
            }
            PayrollStatus::Draft => {}
        }
    }

    let updated = store.payroll_runs[idx].clone();
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id: updated.tenant_id,
        branch_id: updated.branch_id,
        actor_name: claims.full_name,
        action: "payroll_status_changed".into(),
        entity_type: "payroll".into(),
        entity_id: Some(updated.id),
        details: format!(
            "Status Payroll {} diubah menjadi {:?} (Total Rp{})",
            updated.period_label, updated.status, updated.total_net_pay
        ),
        created_at: Utc::now(),
    });

    Ok(Json(updated))
}
