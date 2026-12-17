use axum::{
    extract::{Query, State},
    Json,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{AuditLog, OrderStatus, RoleCode, TableStatus};
use crate::modules::auth::{ensure_roles, Claims};
use crate::state::{AppState, BRANCH_CANGGU, BRANCH_DAGO, BRANCH_KEMANG, TENANT_KOPI_BOTANI};

#[derive(Debug, Deserialize)]
pub struct DashboardQuery {
    pub tenant_id: Option<Uuid>,
    pub branch_id: Option<Uuid>,
}

#[derive(Debug, Serialize)]
pub struct BranchPerformance {
    pub branch_id: Uuid,
    pub branch_slug: String,
    pub branch_name: String,
    pub city: String,
    pub is_open: bool,
    pub active_cashier: String,
    pub revenue_today: i64,
    pub transactions_today: i64,
    pub occupied_tables: usize,
    pub total_tables: usize,
    pub critical_stock_count: usize,
}

#[derive(Debug, Serialize)]
pub struct TopMenuStat {
    pub menu_id: Uuid,
    pub name: String,
    pub category: String,
    pub sold_30d: i32,
    pub gross_margin_pct: i32,
    pub revenue_estimate: i64,
}

#[derive(Debug, Serialize)]
pub struct PeakHourPoint {
    pub hour: String,
    pub orders: i32,
}

#[derive(Debug, Serialize)]
pub struct DashboardSummaryResponse {
    pub tenant_name: String,
    pub plan_code: String,
    pub total_revenue_today: i64,
    pub total_transactions_today: i64,
    pub active_bookings_today: usize,
    pub critical_stock_alerts: usize,
    pub branch_performances: Vec<BranchPerformance>,
    pub top_menus: Vec<TopMenuStat>,
    pub peak_hours: Vec<PeakHourPoint>,
    pub recent_audit_logs: Vec<AuditLog>,
}

/// GET /dashboard/summary — Multi-branch Owner/Manager KPI & Analytics payload (JWT + strict tenant isolation)
pub async fn get_dashboard_summary(
    claims: Claims,
    Query(query): Query<DashboardQuery>,
    State(state): State<AppState>,
) -> AppResult<Json<DashboardSummaryResponse>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let store = state.store.read().await;
    let tenant_id = if claims.role == RoleCode::SuperAdmin {
        query.tenant_id.unwrap_or(TENANT_KOPI_BOTANI)
    } else {
        claims
            .tenant_id
            .ok_or_else(|| AppError::Forbidden("Akses tenant tidak valid".into()))?
    };

    let tenant = store
        .tenants
        .iter()
        .find(|t| t.id == tenant_id)
        .cloned()
        .unwrap_or_else(|| store.tenants[0].clone());

    let branches: Vec<_> = store
        .branches
        .iter()
        .filter(|b| b.tenant_id == tenant.id)
        .filter(|b| query.branch_id.is_none() || query.branch_id == Some(b.id))
        .collect();

    let mut branch_performances = Vec::new();
    let mut total_revenue_today: i64 = 0;
    let mut total_transactions_today: i64 = 0;
    let mut total_critical_stock: usize = 0;

    for b in &branches {
        // Baseline historical revenue today + live orders from store
        let baseline_rev: i64 = if b.id == BRANCH_KEMANG {
            14_850_000
        } else if b.id == BRANCH_CANGGU {
            18_420_000
        } else if b.id == BRANCH_DAGO {
            9_680_000
        } else {
            4_200_000
        };
        let baseline_tx: i64 = if b.id == BRANCH_KEMANG {
            118
        } else if b.id == BRANCH_CANGGU {
            142
        } else if b.id == BRANCH_DAGO {
            86
        } else {
            40
        };

        let live_orders: Vec<_> = store
            .orders
            .iter()
            .filter(|o| o.branch_id == b.id && o.status != OrderStatus::Cancelled)
            .collect();
        let live_rev: i64 = live_orders.iter().map(|o| o.grand_total).sum();
        let live_tx = live_orders.len() as i64;

        let branch_tables: Vec<_> = store.tables.iter().filter(|t| t.branch_id == b.id).collect();
        let occupied = branch_tables
            .iter()
            .filter(|t| {
                matches!(
                    t.status,
                    TableStatus::Occupied | TableStatus::PreorderReady
                )
            })
            .count();

        let crit_stock = store
            .ingredients
            .iter()
            .filter(|i| i.branch_id == b.id && i.current_stock <= i.min_threshold)
            .count();

        let rev = baseline_rev + live_rev;
        let tx = baseline_tx + live_tx;

        total_revenue_today += rev;
        total_transactions_today += tx;
        total_critical_stock += crit_stock;

        branch_performances.push(BranchPerformance {
            branch_id: b.id,
            branch_slug: b.slug.clone(),
            branch_name: b.name.clone(),
            city: b.city.clone(),
            is_open: b.is_open,
            active_cashier: b
                .active_cashier_name
                .clone()
                .unwrap_or_else(|| "-".to_string()),
            revenue_today: rev,
            transactions_today: tx,
            occupied_tables: occupied,
            total_tables: branch_tables.len(),
            critical_stock_count: crit_stock,
        });
    }

    let active_bookings_today = store
        .bookings
        .iter()
        .filter(|bk| bk.tenant_id == tenant.id)
        .filter(|bk| query.branch_id.is_none() || query.branch_id == Some(bk.branch_id))
        .filter(|bk| {
            !matches!(
                bk.status,
                crate::models::BookingStatus::Cancelled | crate::models::BookingStatus::Expired
            )
        })
        .count();

    let mut top_menus: Vec<TopMenuStat> = store
        .menus
        .iter()
        .filter(|m| m.tenant_id == tenant.id)
        .map(|m| {
            let margin = if m.base_price > 0 {
                (((m.base_price - m.cost_of_goods) * 100) / m.base_price) as i32
            } else {
                0
            };
            TopMenuStat {
                menu_id: m.id,
                name: m.name.clone(),
                category: m.category.clone(),
                sold_30d: m.sales_30d,
                gross_margin_pct: margin,
                revenue_estimate: (m.sales_30d as i64) * m.base_price,
            }
        })
        .collect();
    top_menus.sort_by(|a, b| b.sold_30d.cmp(&a.sold_30d));
    top_menus.truncate(5);

    let peak_hours = vec![
        PeakHourPoint { hour: "08:00".into(), orders: 24 },
        PeakHourPoint { hour: "10:00".into(), orders: 48 },
        PeakHourPoint { hour: "12:00".into(), orders: 76 },
        PeakHourPoint { hour: "14:00".into(), orders: 62 },
        PeakHourPoint { hour: "16:00".into(), orders: 84 },
        PeakHourPoint { hour: "18:00".into(), orders: 59 },
        PeakHourPoint { hour: "20:00".into(), orders: 41 },
    ];

    let mut recent_audit_logs: Vec<AuditLog> = store
        .audit_logs
        .iter()
        .filter(|a| a.tenant_id == tenant.id)
        .cloned()
        .collect();
    recent_audit_logs.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    recent_audit_logs.truncate(10);

    Ok(Json(DashboardSummaryResponse {
        tenant_name: tenant.name,
        plan_code: tenant.plan_code,
        total_revenue_today,
        total_transactions_today,
        active_bookings_today,
        critical_stock_alerts: total_critical_stock,
        branch_performances,
        top_menus,
        peak_hours,
        recent_audit_logs,
    }))
}
