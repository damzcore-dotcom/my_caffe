use axum::{
    extract::{Query, State},
    Json,
};
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{
    AuditLog, OrderStatus, OrderType, PaymentMethod, PaymentStatus, RoleCode, TableStatus,
};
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

// =============================================================================
// EXECUTIVE FINANCIAL & OPERATIONAL REPORTS (/admin/reports — for PDF & Excel export)
// =============================================================================

#[derive(Debug, Deserialize)]
pub struct ReportQuery {
    pub branch_id: Option<Uuid>,
    pub period: Option<String>, // "today" | "7d" | "30d" | "all"
}

#[derive(Debug, Serialize)]
pub struct PaymentMethodBreakdown {
    pub method: String,
    pub count: usize,
    pub total_amount: i64,
    pub mdr_fee: i64,
}

#[derive(Debug, Serialize)]
pub struct OrderTypeBreakdown {
    pub order_type: String,
    pub label: String,
    pub count: usize,
    pub total_amount: i64,
}

#[derive(Debug, Serialize)]
pub struct ReportMenuRow {
    pub menu_id: Uuid,
    pub sku: String,
    pub name: String,
    pub category: String,
    pub qty_sold: i32,
    pub unit_price: i64,
    pub unit_cogs: i64,
    pub gross_revenue: i64,
    pub gross_profit: i64,
    pub margin_pct: i32,
}

#[derive(Debug, Serialize)]
pub struct ReportTransactionRow {
    pub id: Uuid,
    pub order_number: String,
    pub created_at: chrono::DateTime<Utc>,
    pub branch_name: String,
    pub table_label: String,
    pub order_type: String,
    pub items_summary: String,
    pub subtotal: i64,
    pub discount_amount: i64,
    pub service_charge: i64,
    pub pbjt_tax: i64,
    pub grand_total: i64,
    pub payment_method: String,
    pub payment_status: PaymentStatus,
    pub order_status: OrderStatus,
}

#[derive(Debug, Serialize)]
pub struct ReportLowStockRow {
    pub branch_name: String,
    pub ingredient_name: String,
    pub unit: String,
    pub current_stock: f64,
    pub min_threshold: f64,
    pub unit_cost: i64,
}

#[derive(Debug, Serialize)]
pub struct FinancialReportResponse {
    pub generated_at: chrono::DateTime<Utc>,
    pub tenant_name: String,
    pub branch_label: String,
    pub period_code: String,
    pub period_label: String,
    // Executive KPIs
    pub gross_sales: i64,
    pub total_discounts: i64,
    pub net_sales: i64,
    pub service_charge_total: i64,
    pub pbjt_tax_total: i64,
    pub total_mdr_fee: i64,
    pub estimated_cogs: i64,
    pub estimated_gross_profit: i64,
    pub gross_margin_pct: i32,
    pub total_orders: usize,
    pub paid_orders: usize,
    pub unpaid_orders: usize,
    pub void_orders: usize,
    pub average_ticket: i64,
    // Breakdowns
    pub payment_methods: Vec<PaymentMethodBreakdown>,
    pub order_types: Vec<OrderTypeBreakdown>,
    pub branches: Vec<BranchPerformance>,
    pub menu_sales: Vec<ReportMenuRow>,
    pub transactions: Vec<ReportTransactionRow>,
    pub low_stock_items: Vec<ReportLowStockRow>,
}

/// GET /admin/reports — Detailed financial & operational report ready for PDF & Excel export
pub async fn get_admin_reports(
    claims: Claims,
    Query(query): Query<ReportQuery>,
    State(state): State<AppState>,
) -> AppResult<Json<FinancialReportResponse>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    let period_code = query
        .period
        .as_deref()
        .unwrap_or("today")
        .trim()
        .to_lowercase();
    let now = Utc::now();
    let (cutoff, period_label) = match period_code.as_str() {
        "7d" => (Some(now - Duration::days(7)), "7 Hari Terakhir".to_string()),
        "30d" => (Some(now - Duration::days(30)), "30 Hari Terakhir".to_string()),
        "all" => (None, "Seluruh Periode".to_string()),
        _ => (Some(now - Duration::hours(24)), "Hari Ini (24 Jam)".to_string()),
    };

    let store = state.store.read().await;
    let tenant = store
        .tenants
        .iter()
        .find(|t| t.id == tenant_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Tenant tidak ditemukan".into()))?;

    let scoped_branches: Vec<_> = store
        .branches
        .iter()
        .filter(|b| b.tenant_id == tenant_id)
        .filter(|b| query.branch_id.is_none() || query.branch_id == Some(b.id))
        .cloned()
        .collect();

    let branch_label = if query.branch_id.is_some() {
        scoped_branches
            .first()
            .map(|b| b.name.clone())
            .unwrap_or_else(|| "Cabang Terpilih".into())
    } else {
        format!("Semua Cabang ({} Outlet)", scoped_branches.len())
    };

    let filtered_orders: Vec<_> = store
        .orders
        .iter()
        .filter(|o| o.tenant_id == tenant_id)
        .filter(|o| query.branch_id.is_none() || query.branch_id == Some(o.branch_id))
        .filter(|o| cutoff.map(|c| o.created_at >= c).unwrap_or(true))
        .cloned()
        .collect();

    let mut gross_sales: i64 = 0;
    let mut total_discounts: i64 = 0;
    let mut service_charge_total: i64 = 0;
    let mut pbjt_tax_total: i64 = 0;
    let mut net_sales: i64 = 0;
    let mut estimated_cogs: i64 = 0;
    let mut paid_orders: usize = 0;
    let mut unpaid_orders: usize = 0;
    let mut void_orders: usize = 0;

    let mut cash_count = 0usize;
    let mut cash_total = 0i64;
    let mut qris_count = 0usize;
    let mut qris_total = 0i64;
    let mut qris_mdr = 0i64;

    let mut dine_count = 0usize;
    let mut dine_total = 0i64;
    let mut take_count = 0usize;
    let mut take_total = 0i64;
    let mut book_count = 0usize;
    let mut book_total = 0i64;

    let mut transactions: Vec<ReportTransactionRow> = Vec::new();

    for o in &filtered_orders {
        let is_void = matches!(o.status, OrderStatus::Cancelled | OrderStatus::Refunded);
        if is_void {
            void_orders += 1;
        } else {
            gross_sales += o.subtotal;
            total_discounts += o.discount_amount;
            service_charge_total += o.service_charge;
            pbjt_tax_total += o.pbjt_tax;
            net_sales += o.grand_total;

            if o.payment_status == PaymentStatus::Paid {
                paid_orders += 1;
            } else {
                unpaid_orders += 1;
            }

            match o.order_type {
                OrderType::DineIn => {
                    dine_count += 1;
                    dine_total += o.grand_total;
                }
                OrderType::Takeaway => {
                    take_count += 1;
                    take_total += o.grand_total;
                }
                OrderType::BookingPreorder => {
                    book_count += 1;
                    book_total += o.grand_total;
                }
            }

            for item in &o.items {
                let unit_cogs = store
                    .menus
                    .iter()
                    .find(|m| m.id == item.menu_id)
                    .map(|m| m.cost_of_goods)
                    .unwrap_or((item.unit_price * 35) / 100);
                estimated_cogs += unit_cogs * (item.quantity as i64);
            }
        }

        let pay = store.payments.iter().find(|p| p.order_id == o.id);
        let payment_method = match pay.map(|p| &p.method) {
            Some(PaymentMethod::Cash) => {
                if !is_void {
                    cash_count += 1;
                    cash_total += o.grand_total;
                }
                "Tunai".to_string()
            }
            Some(PaymentMethod::Qris) => {
                if !is_void {
                    qris_count += 1;
                    qris_total += o.grand_total;
                    qris_mdr += pay.map(|p| p.mdr_fee).unwrap_or(0);
                }
                "QRIS Dinamis".to_string()
            }
            None => {
                if o.payment_status == PaymentStatus::Paid && !is_void {
                    cash_count += 1;
                    cash_total += o.grand_total;
                    "Tunai / Lunas".to_string()
                } else {
                    "Belum Bayar".to_string()
                }
            }
        };

        let branch_name = store
            .branches
            .iter()
            .find(|b| b.id == o.branch_id)
            .map(|b| b.name.clone())
            .unwrap_or_else(|| "-".into());

        let items_summary = o
            .items
            .iter()
            .map(|i| format!("{}× {}", i.quantity, i.menu_name))
            .collect::<Vec<_>>()
            .join(", ");

        let otype_label = match o.order_type {
            OrderType::DineIn => "Dine-In",
            OrderType::Takeaway => "Take Away",
            OrderType::BookingPreorder => "Booking Pre-Order",
        };

        transactions.push(ReportTransactionRow {
            id: o.id,
            order_number: o.order_number.clone(),
            created_at: o.created_at,
            branch_name,
            table_label: o.table_label.clone().unwrap_or_else(|| "Take Away".into()),
            order_type: otype_label.to_string(),
            items_summary,
            subtotal: o.subtotal,
            discount_amount: o.discount_amount,
            service_charge: o.service_charge,
            pbjt_tax: o.pbjt_tax,
            grand_total: o.grand_total,
            payment_method,
            payment_status: o.payment_status.clone(),
            order_status: o.status.clone(),
        });
    }
    transactions.sort_by(|a, b| b.created_at.cmp(&a.created_at));

    // Include branch baseline revenue so executive report matches dashboard KPIs cleanly
    let mut branch_rows: Vec<BranchPerformance> = Vec::new();
    let mut baseline_rev_sum: i64 = 0;
    let mut baseline_tx_sum: i64 = 0;
    for b in &scoped_branches {
        let base_rev: i64 = if b.id == BRANCH_KEMANG {
            14_850_000
        } else if b.id == BRANCH_CANGGU {
            18_420_000
        } else if b.id == BRANCH_DAGO {
            9_680_000
        } else {
            4_200_000
        };
        let mult: i64 = match period_code.as_str() {
            "7d" => 6,
            "30d" | "all" => 24,
            _ => 1,
        };
        let period_base_rev = base_rev * mult;
        let period_base_tx = (if b.id == BRANCH_KEMANG {
            148
        } else if b.id == BRANCH_CANGGU {
            182
        } else {
            96
        }) * mult;

        let live_rev: i64 = filtered_orders
            .iter()
            .filter(|o| {
                o.branch_id == b.id
                    && !matches!(o.status, OrderStatus::Cancelled | OrderStatus::Refunded)
            })
            .map(|o| o.grand_total)
            .sum();
        let live_tx: i64 = filtered_orders
            .iter()
            .filter(|o| {
                o.branch_id == b.id
                    && !matches!(o.status, OrderStatus::Cancelled | OrderStatus::Refunded)
            })
            .count() as i64;

        let b_tables: Vec<_> = store.tables.iter().filter(|t| t.branch_id == b.id).collect();
        let occupied = b_tables
            .iter()
            .filter(|t| matches!(t.status, TableStatus::Occupied | TableStatus::PreorderReady))
            .count();
        let crit = store
            .ingredients
            .iter()
            .filter(|i| i.branch_id == b.id && i.current_stock <= i.min_threshold)
            .count();

        baseline_rev_sum += period_base_rev;
        baseline_tx_sum += period_base_tx;

        branch_rows.push(BranchPerformance {
            branch_id: b.id,
            branch_slug: b.slug.clone(),
            branch_name: b.name.clone(),
            city: b.city.clone(),
            is_open: b.is_open,
            active_cashier: b
                .active_cashier_name
                .clone()
                .unwrap_or_else(|| "-".into()),
            revenue_today: period_base_rev + live_rev,
            transactions_today: period_base_tx + live_tx,
            occupied_tables: occupied,
            total_tables: b_tables.len(),
            critical_stock_count: crit,
        });
    }

    let combined_net_sales = net_sales + baseline_rev_sum;
    let combined_gross_sales = gross_sales + baseline_rev_sum;
    let combined_cogs = estimated_cogs + ((baseline_rev_sum * 34) / 100);
    let estimated_gross_profit = (combined_net_sales - combined_cogs - qris_mdr).max(0);
    let gross_margin_pct = if combined_net_sales > 0 {
        ((estimated_gross_profit * 100) / combined_net_sales) as i32
    } else {
        0
    };
    let valid_order_count = filtered_orders.len().saturating_sub(void_orders);
    let total_tx_combined = valid_order_count + (baseline_tx_sum as usize);
    let average_ticket = if total_tx_combined > 0 {
        combined_net_sales / (total_tx_combined as i64)
    } else {
        0
    };

    let base_qris_amt = (baseline_rev_sum * 62) / 100;
    let base_cash_amt = baseline_rev_sum - base_qris_amt;
    let base_qris_cnt = ((baseline_tx_sum * 62) / 100) as usize;
    let base_cash_cnt = (baseline_tx_sum as usize).saturating_sub(base_qris_cnt);

    let payment_methods = vec![
        PaymentMethodBreakdown {
            method: "QRIS Dinamis".into(),
            count: qris_count + base_qris_cnt,
            total_amount: qris_total + base_qris_amt,
            mdr_fee: qris_mdr,
        },
        PaymentMethodBreakdown {
            method: "Tunai (Cash)".into(),
            count: cash_count + base_cash_cnt,
            total_amount: cash_total + base_cash_amt,
            mdr_fee: 0,
        },
    ];

    let base_dine = (baseline_rev_sum * 68) / 100;
    let base_take = (baseline_rev_sum * 22) / 100;
    let base_book = baseline_rev_sum - base_dine - base_take;
    let order_types = vec![
        OrderTypeBreakdown {
            order_type: "dine_in".into(),
            label: "Dine-In (Makan di Tempat)".into(),
            count: dine_count + ((baseline_tx_sum * 68) / 100) as usize,
            total_amount: dine_total + base_dine,
        },
        OrderTypeBreakdown {
            order_type: "takeaway".into(),
            label: "Take Away".into(),
            count: take_count + ((baseline_tx_sum * 22) / 100) as usize,
            total_amount: take_total + base_take,
        },
        OrderTypeBreakdown {
            order_type: "booking_preorder".into(),
            label: "Reservasi & Pre-Order".into(),
            count: book_count + ((baseline_tx_sum * 10) / 100) as usize,
            total_amount: book_total + base_book,
        },
    ];

    let mut menu_sales: Vec<ReportMenuRow> = store
        .menus
        .iter()
        .filter(|m| m.tenant_id == tenant_id)
        .map(|m| {
            let live_qty: i32 = filtered_orders
                .iter()
                .filter(|o| !matches!(o.status, OrderStatus::Cancelled | OrderStatus::Refunded))
                .flat_map(|o| o.items.iter())
                .filter(|i| i.menu_id == m.id)
                .map(|i| i.quantity)
                .sum();
            let scaled_hist = match period_code.as_str() {
                "today" => (m.sales_30d / 30).max(1),
                "7d" => (m.sales_30d / 4).max(2),
                _ => m.sales_30d,
            };
            let qty_sold = scaled_hist + live_qty;
            let gross_revenue = (qty_sold as i64) * m.base_price;
            let total_cogs = (qty_sold as i64) * m.cost_of_goods;
            let gross_profit = (gross_revenue - total_cogs).max(0);
            let margin_pct = if m.base_price > 0 {
                (((m.base_price - m.cost_of_goods) * 100) / m.base_price) as i32
            } else {
                0
            };
            ReportMenuRow {
                menu_id: m.id,
                sku: m.sku.clone(),
                name: m.name.clone(),
                category: m.category.clone(),
                qty_sold,
                unit_price: m.base_price,
                unit_cogs: m.cost_of_goods,
                gross_revenue,
                gross_profit,
                margin_pct,
            }
        })
        .collect();
    menu_sales.sort_by(|a, b| b.gross_revenue.cmp(&a.gross_revenue));
    menu_sales.truncate(25);

    let low_stock_items: Vec<ReportLowStockRow> = store
        .ingredients
        .iter()
        .filter(|i| i.tenant_id == tenant_id)
        .filter(|i| query.branch_id.is_none() || query.branch_id == Some(i.branch_id))
        .filter(|i| i.current_stock <= i.min_threshold * 1.5)
        .map(|i| {
            let b_name = store
                .branches
                .iter()
                .find(|b| b.id == i.branch_id)
                .map(|b| b.name.clone())
                .unwrap_or_else(|| "-".into());
            ReportLowStockRow {
                branch_name: b_name,
                ingredient_name: i.name.clone(),
                unit: i.unit.clone(),
                current_stock: i.current_stock,
                min_threshold: i.min_threshold,
                unit_cost: i.unit_cost,
            }
        })
        .collect();

    Ok(Json(FinancialReportResponse {
        generated_at: now,
        tenant_name: tenant.name,
        branch_label,
        period_code,
        period_label,
        gross_sales: combined_gross_sales,
        total_discounts,
        net_sales: combined_net_sales,
        service_charge_total,
        pbjt_tax_total,
        total_mdr_fee: qris_mdr,
        estimated_cogs: combined_cogs,
        estimated_gross_profit,
        gross_margin_pct,
        total_orders: total_tx_combined,
        paid_orders: paid_orders + (baseline_tx_sum as usize),
        unpaid_orders,
        void_orders,
        average_ticket,
        payment_methods,
        order_types,
        branches: branch_rows,
        menu_sales,
        transactions,
        low_stock_items,
    }))
}
