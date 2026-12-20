"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Layers,
  Plus,
  Receipt,
  Search,
  ShieldAlert,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from "lucide-react";
import { authFetch, formatRp } from "@/lib/api";
import { resolveAbsoluteLogoUrl } from "@/lib/brand";
import type { Branch, BranchPerformance } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

interface PaymentMethodBreakdown {
  method: string;
  count: number;
  total_amount: number;
  mdr_fee: number;
}

interface OrderTypeBreakdown {
  order_type: string;
  label: string;
  count: number;
  total_amount: number;
}

interface DailyTrendPoint {
  date: string;
  orders: number;
  net_sales: number;
  cogs: number;
  gross_profit: number;
}

interface CategorySalesRow {
  category: string;
  qty_sold: number;
  revenue: number;
  cogs: number;
  gross_profit: number;
  share_pct: number;
}

interface VoidAuditRow {
  order_number: string;
  created_at: string;
  branch_name: string;
  table_label: string;
  items_summary: string;
  amount: number;
  status: string;
}

interface ShiftReconRow {
  id: string;
  branch_name: string;
  cashier_name: string;
  opened_at: string;
  closed_at?: string | null;
  opening_cash: number;
  expected_cash: number;
  actual_cash?: number | null;
  variance: number;
  status: string;
}

interface OperationalExpense {
  id: string;
  branch_id?: string | null;
  category: string;
  description: string;
  amount: number;
  expense_date: string;
  payment_source: string;
  recorded_by: string;
  created_at: string;
}

interface PayrollSummaryRow {
  id: string;
  period_month: string;
  period_label: string;
  status: "draft" | "approved" | "paid";
  total_employees: number;
  total_net_pay: number;
  payment_method: string;
}

interface ReportMenuRow {
  menu_id: string;
  sku: string;
  name: string;
  category: string;
  qty_sold: number;
  unit_price: number;
  unit_cogs: number;
  gross_revenue: number;
  gross_profit: number;
  margin_pct: number;
}

interface ReportTransactionRow {
  id: string;
  order_number: string;
  created_at: string;
  branch_name: string;
  table_label: string;
  order_type: string;
  items_summary: string;
  subtotal: number;
  discount_amount: number;
  service_charge: number;
  pbjt_tax: number;
  grand_total: number;
  payment_method: string;
  payment_status: string;
  order_status: string;
}

interface ReportLowStockRow {
  branch_name: string;
  ingredient_name: string;
  unit: string;
  current_stock: number;
  min_threshold: number;
  unit_cost: number;
}

interface FinancialReportResponse {
  generated_at: string;
  tenant_name: string;
  tenant_logo_url?: string;
  branch_label: string;
  period_code: string;
  period_label: string;
  start_date?: string | null;
  end_date?: string | null;
  gross_sales: number;
  total_discounts: number;
  net_sales: number;
  service_charge_total: number;
  pbjt_tax_total: number;
  grand_total_billed: number;
  cash_collected_total: number;
  open_bill_receivable: number;
  total_mdr_fee: number;
  estimated_cogs: number;
  estimated_gross_profit: number;
  gross_margin_pct: number;
  operational_expense_total: number;
  payroll_expense_total: number;
  payroll_draft_total: number;
  net_operating_profit: number;
  net_margin_pct: number;
  total_orders: number;
  paid_orders: number;
  unpaid_orders: number;
  void_orders: number;
  void_total_amount: number;
  average_ticket: number;
  payment_methods: PaymentMethodBreakdown[];
  order_types: OrderTypeBreakdown[];
  daily_trend: DailyTrendPoint[];
  category_sales: CategorySalesRow[];
  branches: BranchPerformance[];
  menu_sales: ReportMenuRow[];
  transactions: ReportTransactionRow[];
  void_audit_rows: VoidAuditRow[];
  shift_reconciliations: ShiftReconRow[];
  expenses: OperationalExpense[];
  payroll_runs_summary: PayrollSummaryRow[];
  low_stock_items: ReportLowStockRow[];
}

function escapeXml(val: string | number): string {
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeHtml(val: string | number): string {
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatRpSigned(amount: number): string {
  if (amount < 0) return `-${formatRp(Math.abs(amount))}`;
  return formatRp(amount);
}

function buildMultiSheetExcelXml(report: FinancialReportResponse): string {
  const cell = (val: string | number, style?: string, type?: "String" | "Number") => {
    const t = type || (typeof val === "number" ? "Number" : "String");
    const st = style ? ` ss:StyleID="${style}"` : "";
    return `<Cell${st}><Data ss:Type="${t}">${escapeXml(val)}</Data></Cell>`;
  };
  const row = (cells: string[]) => `<Row>${cells.join("")}</Row>`;
  const dateStr = new Date(report.generated_at).toLocaleString("id-ID");

  // Sheet 1: Laporan Laba Rugi (P&L) & Rekonsiliasi Kas
  const s1Rows = [
    row([cell(`CMS (CAFFE MANAGEMENT SYSTEM) — LAPORAN LABA RUGI (P&L) — ${report.tenant_name.toUpperCase()}`, "Title")]),
    row([cell(`Cabang: ${report.branch_label} | Periode: ${report.period_label} | 100% Data Transaksi Nyata | Dicetak: ${dateStr}`, "Sub")]),
    row([]),
    row([cell("Komponen Laporan Laba Rugi (P&L)", "Hdr"), cell("Nominal (Rp)", "Hdr"), cell("Keterangan", "Hdr")]),
    row([cell("1. Penjualan Kotor (Gross Sales)"), cell(report.gross_sales, "Cur", "Number"), cell("Subtotal seluruh pesanan valid")]),
    row([cell("2. (-) Diskon & Promo"), cell(-report.total_discounts, "Cur", "Number"), cell("Voucher & promo terpakai")]),
    row([cell("3. (=) PENJUALAN BERSIH (NET SALES)", "Bold"), cell(report.net_sales, "CurBold", "Number"), cell("Pendapatan murni kafe (di luar pajak PBJT)")]),
    row([cell("4. (-) HPP Bahan Baku (COGS Resep BOM)"), cell(-report.estimated_cogs, "Cur", "Number"), cell("Berdasarkan resep & HPP menu")]),
    row([cell(`5. (=) LABA KOTOR (GROSS PROFIT — Margin ${report.gross_margin_pct}%)`, "Bold"), cell(report.estimated_gross_profit, "CurBold", "Number"), cell("Net Sales dikurangi HPP")]),
    row([cell("6. (+) Pendapatan Service Charge"), cell(report.service_charge_total, "Cur", "Number"), cell("Biaya layanan tertagih")]),
    row([cell("7. (-) Biaya MDR QRIS (Payment Gateway)"), cell(-report.total_mdr_fee, "Cur", "Number"), cell("Potongan MDR Bank Indonesia")]),
    row([cell("8. (-) Beban Gaji & Tunjangan Karyawan (Payroll)"), cell(-report.payroll_expense_total, "Cur", "Number"), cell("Payroll Approved/Paid periode ini")]),
    row([cell("9. (-) Biaya Operasional Lain (OPEX)"), cell(-report.operational_expense_total, "Cur", "Number"), cell("Listrik, sewa, kemasan, internet, dll")]),
    row([cell(`10. (=) LABA BERSIH OPERASIONAL (NET PROFIT — Margin ${report.net_margin_pct}%)`, "Bold"), cell(report.net_operating_profit, "CurBold", "Number"), cell("Keuntungan bersih operasional kafe")]),
    row([]),
    row([cell("REKONSILIASI KAS & KEWAJIBAN PAJAK", "Hdr"), cell("Nominal (Rp)", "Hdr"), cell("Status", "Hdr")]),
    row([cell("Titipan Pajak PBJT Restoran"), cell(report.pbjt_tax_total, "Cur", "Number"), cell("Kewajiban setor Pemda (bukan omzet)")]),
    row([cell("Total Tagihan Keseluruhan (Grand Total Billed)"), cell(report.grand_total_billed, "Cur", "Number"), cell(`${report.total_orders} transaksi valid`)]),
    row([cell("Kas Masuk Terealisasi (Lunas)"), cell(report.cash_collected_total, "CurBold", "Number"), cell(`${report.paid_orders} order lunas`)]),
    row([cell("Piutang Berjalan (Open Bill Belum Bayar)"), cell(report.open_bill_receivable, "Cur", "Number"), cell(`${report.unpaid_orders} order open bill`)]),
    row([cell("Total Transaksi Void / Batal"), cell(report.void_total_amount, "Cur", "Number"), cell(`${report.void_orders} order dibatalkan`)]),
    row([cell("Rata-rata Nilai Struk (Avg Ticket)"), cell(report.average_ticket, "Cur", "Number"), cell("Grand Total / Transaksi Valid")]),
  ];

  // Sheet 2: Arus Kas, Metode Bayar & Shift Kasir
  const s2Rows = [
    row([cell("METODE PEMBAYARAN", "Hdr"), cell("Transaksi", "Hdr"), cell("Total Nominal (Rp)", "Hdr"), cell("Biaya MDR (Rp)", "Hdr")]),
    ...report.payment_methods.map((p) =>
      row([cell(p.method, "Bold"), cell(p.count, "Num", "Number"), cell(p.total_amount, "Cur", "Number"), cell(p.mdr_fee, "Cur", "Number")])
    ),
    row([]),
    row([cell("TIPE LAYANAN PESANAN", "Hdr"), cell("Jumlah Order", "Hdr"), cell("Omzet Bersih (Rp)", "Hdr")]),
    ...report.order_types.map((t) =>
      row([cell(t.label, "Bold"), cell(t.count, "Num", "Number"), cell(t.total_amount, "Cur", "Number")])
    ),
    row([]),
    row([cell("REKONSILIASI TUTUP SHIFT KASIR", "Title")]),
    row([cell("Cabang", "Hdr"), cell("Kasir", "Hdr"), cell("Modal Awal", "Hdr"), cell("Kas Sistem", "Hdr"), cell("Kas Fisik", "Hdr"), cell("Selisih (Variance)", "Hdr"), cell("Status", "Hdr")]),
    ...report.shift_reconciliations.map((s) =>
      row([
        cell(s.branch_name),
        cell(s.cashier_name, "Bold"),
        cell(s.opening_cash, "Cur", "Number"),
        cell(s.expected_cash, "Cur", "Number"),
        cell(s.actual_cash ?? 0, "Cur", "Number"),
        cell(s.variance, "CurBold", "Number"),
        cell(s.status.toUpperCase()),
      ])
    ),
  ];

  // Sheet 3: Rincian Transaksi & Audit Void
  const s3Rows = [
    row([
      cell("No. Order", "Hdr"),
      cell("Waktu (WIB)", "Hdr"),
      cell("Cabang", "Hdr"),
      cell("Meja / Pelanggan", "Hdr"),
      cell("Mode", "Hdr"),
      cell("Rincian Menu", "Hdr"),
      cell("Subtotal", "Hdr"),
      cell("Diskon", "Hdr"),
      cell("Service", "Hdr"),
      cell("PBJT", "Hdr"),
      cell("Total Akhir", "Hdr"),
      cell("Metode Bayar", "Hdr"),
      cell("Status Bayar", "Hdr"),
      cell("Status Order", "Hdr"),
    ]),
    ...report.transactions.map((t) =>
      row([
        cell(t.order_number, "Bold"),
        cell(new Date(t.created_at).toLocaleString("id-ID")),
        cell(t.branch_name),
        cell(t.table_label),
        cell(t.order_type),
        cell(t.items_summary),
        cell(t.subtotal, "Cur", "Number"),
        cell(t.discount_amount, "Cur", "Number"),
        cell(t.service_charge, "Cur", "Number"),
        cell(t.pbjt_tax, "Cur", "Number"),
        cell(t.grand_total, "CurBold", "Number"),
        cell(t.payment_method),
        cell(t.payment_status.toUpperCase()),
        cell(t.order_status.toUpperCase()),
      ])
    ),
  ];

  // Sheet 4: Performa Menu & Kategori
  const s4Rows = [
    row([cell("PENJUALAN PER KATEGORI", "Title")]),
    row([cell("Kategori", "Hdr"), cell("Qty Terjual", "Hdr"), cell("Omzet", "Hdr"), cell("HPP", "Hdr"), cell("Laba Kotor", "Hdr"), cell("Kontribusi %", "Hdr")]),
    ...report.category_sales.map((c) =>
      row([
        cell(c.category, "Bold"),
        cell(c.qty_sold, "Num", "Number"),
        cell(c.revenue, "Cur", "Number"),
        cell(c.cogs, "Cur", "Number"),
        cell(c.gross_profit, "CurBold", "Number"),
        cell(`${c.share_pct}%`),
      ])
    ),
    row([]),
    row([cell("PERFORMA PER MENU (TERJUAL REAL)", "Title")]),
    row([cell("SKU", "Hdr"), cell("Nama Menu", "Hdr"), cell("Kategori", "Hdr"), cell("Qty", "Hdr"), cell("Harga", "Hdr"), cell("HPP", "Hdr"), cell("Omzet", "Hdr"), cell("Laba Kotor", "Hdr"), cell("Margin", "Hdr")]),
    ...report.menu_sales.map((m) =>
      row([
        cell(m.sku),
        cell(m.name, "Bold"),
        cell(m.category),
        cell(m.qty_sold, "Num", "Number"),
        cell(m.unit_price, "Cur", "Number"),
        cell(m.unit_cogs, "Cur", "Number"),
        cell(m.gross_revenue, "Cur", "Number"),
        cell(m.gross_profit, "CurBold", "Number"),
        cell(`${m.margin_pct}%`),
      ])
    ),
  ];

  // Sheet 5: Pengeluaran Operasional & Payroll Karyawan
  const s5Rows = [
    row([cell("BIAYA OPERASIONAL (OPEX)", "Title")]),
    row([cell("Tanggal", "Hdr"), cell("Kategori", "Hdr"), cell("Keterangan", "Hdr"), cell("Sumber Dana", "Hdr"), cell("Dicatat Oleh", "Hdr"), cell("Nominal (Rp)", "Hdr")]),
    ...report.expenses.map((e) =>
      row([
        cell(e.expense_date),
        cell(e.category, "Bold"),
        cell(e.description),
        cell(e.payment_source),
        cell(e.recorded_by),
        cell(e.amount, "CurBold", "Number"),
      ])
    ),
    row([]),
    row([cell("BEBAN GAJI & PAYROLL KARYAWAN", "Title")]),
    row([cell("Periode", "Hdr"), cell("Status", "Hdr"), cell("Jml Karyawan", "Hdr"), cell("Metode", "Hdr"), cell("Total Gaji Bersih (Rp)", "Hdr")]),
    ...report.payroll_runs_summary.map((p) =>
      row([
        cell(p.period_label, "Bold"),
        cell(p.status.toUpperCase()),
        cell(p.total_employees, "Num", "Number"),
        cell(p.payment_method),
        cell(p.total_net_pay, "CurBold", "Number"),
      ])
    ),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="10" ss:Color="#1F3A2B"/></Style>
  <Style ss:ID="Title"><Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1" ss:Color="#1F3A2B"/></Style>
  <Style ss:ID="Sub"><Font ss:FontName="Calibri" ss:Size="10" ss:Italic="1" ss:Color="#5C7265"/></Style>
  <Style ss:ID="Hdr"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#2F5740" ss:Pattern="Solid"/></Style>
  <Style ss:ID="Bold"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1F3A2B"/></Style>
  <Style ss:ID="Num"><NumberFormat ss:Format="#,##0"/></Style>
  <Style ss:ID="Cur"><NumberFormat ss:Format="&quot;Rp&quot;#,##0;(&quot;Rp&quot;#,##0);&quot;Rp0&quot;"/></Style>
  <Style ss:ID="CurBold"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1F3A2B"/><Interior ss:Color="#E5F3E7" ss:Pattern="Solid"/><NumberFormat ss:Format="&quot;Rp&quot;#,##0;(&quot;Rp&quot;#,##0);&quot;Rp0&quot;"/></Style>
 </Styles>
 <Worksheet ss:Name="1. Laba Rugi (P&amp;L)"><Table ss:DefaultColumnWidth="185">${s1Rows.join("")}</Table></Worksheet>
 <Worksheet ss:Name="2. Arus Kas &amp; Shift"><Table ss:DefaultColumnWidth="140">${s2Rows.join("")}</Table></Worksheet>
 <Worksheet ss:Name="3. Rincian Transaksi"><Table ss:DefaultColumnWidth="120">${s3Rows.join("")}</Table></Worksheet>
 <Worksheet ss:Name="4. Menu &amp; Kategori"><Table ss:DefaultColumnWidth="130">${s4Rows.join("")}</Table></Worksheet>
 <Worksheet ss:Name="5. OPEX &amp; Payroll"><Table ss:DefaultColumnWidth="145">${s5Rows.join("")}</Table></Worksheet>
</Workbook>`;
}

function openExecutivePdfPrintWindow(
  report: FinancialReportResponse,
  printedBy: string
) {
  const win = window.open("", "_blank", "width=1050,height=840");
  if (!win) {
    window.alert("Pop-up diblokir browser. Izinkan pop-up untuk mencetak Laporan Keuangan PDF A4.");
    return;
  }

  const printedAt = new Date(report.generated_at).toLocaleString("id-ID", {
    dateStyle: "full",
    timeStyle: "short",
  });
  const logoAbs = resolveAbsoluteLogoUrl(report.tenant_logo_url);

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Laporan Keuangan CMS — ${escapeHtml(report.tenant_name)} (${escapeHtml(report.period_label)})</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, -apple-system, sans-serif; color: #1C1917; margin: 0; padding: 0; background: #fff; font-size: 10.5px; line-height: 1.45; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #1F3A2B; padding-bottom: 12px; margin-bottom: 16px; }
  .brand-wrap { display: flex; align-items: center; gap: 12px; }
  .brand-logo { width: 56px; height: 56px; object-fit: contain; background: #fff; border: 1.5px solid #D6D3D1; border-radius: 12px; padding: 4px; flex-shrink: 0; }
  .cms-tag { display: inline-block; background: #1F3A2B; color: #FEF5D4; font-size: 9px; font-weight: 800; letter-spacing: 0.1em; padding: 2px 8px; border-radius: 99px; margin-bottom: 4px; }
  .brand h1 { margin: 0; font-size: 20px; color: #1F3A2B; letter-spacing: -0.02em; }
  .brand p { margin: 2px 0 0; color: #57534E; font-size: 10.5px; }
  .meta { text-align: right; font-size: 10px; color: #57534E; }
  .meta strong { color: #1C1917; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 9px; margin-bottom: 16px; }
  .kpi { border: 1.5px solid #D6D3D1; background: #FAFAF9; border-radius: 10px; padding: 10px 12px; }
  .kpi.primary { border-color: #2F855A; background: #F0FDF4; }
  .kpi.accent { border-color: #C2410C; background: #FFF7ED; }
  .kpi .lbl { font-size: 8.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #57534E; }
  .kpi .val { font-size: 15px; font-weight: 800; color: #1C1917; margin-top: 3px; }
  .kpi .sub { font-size: 9px; color: #44403C; margin-top: 2px; font-weight: 600; }
  h2 { font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #1F3A2B; margin: 14px 0 7px; border-left: 4px solid #EE6C4D; padding-left: 8px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9.8px; }
  th { background: #1F3A2B; color: #fff; text-align: left; padding: 6px 8px; font-weight: 700; }
  td { border-bottom: 1px solid #E7E5E4; padding: 5px 8px; vertical-align: top; }
  tr.subtotal td { background: #F5F5F4; font-weight: 800; border-top: 1.5px solid #A8A29E; }
  tr.total td { background: #ECFDF5; font-weight: 800; font-size: 11px; border-top: 2px solid #1F3A2B; border-bottom: 2px solid #1F3A2B; color: #14532D; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .neg { color: #B91C1C; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 28px; margin-top: 26px; page-break-inside: avoid; }
  .sig-box { text-align: center; font-size: 10px; }
  .sig-line { margin-top: 46px; border-top: 1px solid #1C1917; padding-top: 4px; font-weight: 700; }
  .toolbar { position: sticky; top: 0; background: #1F3A2B; color: #fff; padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
  .toolbar button { background: #EE6C4D; color: #fff; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 12px; }
  @media print { .toolbar { display: none !important; } }
</style>
</head>
<body>
  <div class="toolbar">
    <span><strong>Preview Laporan Keuangan A4 — CMS (Caffe Management System)</strong></span>
    <button onclick="window.print()">Cetak / Simpan PDF</button>
  </div>

  <div class="header">
    <div class="brand-wrap">
      ${logoAbs ? `<img src="${escapeHtml(logoAbs)}" alt="${escapeHtml(report.tenant_name)}" class="brand-logo" />` : ""}
      <div class="brand">
        <span class="cms-tag">CMS • CAFFE MANAGEMENT SYSTEM</span>
        <h1>${escapeHtml(report.tenant_name)}</h1>
        <p>Laporan Keuangan &amp; Laba Rugi (P&amp;L) Resmi • ${escapeHtml(report.branch_label)} • 100% Transaksi Nyata</p>
      </div>
    </div>
    <div class="meta">
      <div><strong>Periode:</strong> ${escapeHtml(report.period_label)}</div>
      <div><strong>Dicetak:</strong> ${escapeHtml(printedAt)}</div>
      <div><strong>Oleh:</strong> ${escapeHtml(printedBy)}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi accent">
      <div class="lbl">Penjualan Bersih (Net Sales)</div>
      <div class="val">${escapeHtml(formatRp(report.net_sales))}</div>
      <div class="sub">Gross: ${escapeHtml(formatRp(report.gross_sales))} • Diskon: ${escapeHtml(formatRp(report.total_discounts))}</div>
    </div>
    <div class="kpi">
      <div class="lbl">Laba Kotor (Gross Profit)</div>
      <div class="val">${escapeHtml(formatRpSigned(report.estimated_gross_profit))}</div>
      <div class="sub">HPP: ${escapeHtml(formatRp(report.estimated_cogs))} • Margin ${report.gross_margin_pct}%</div>
    </div>
    <div class="kpi">
      <div class="lbl">Beban Gaji &amp; OPEX</div>
      <div class="val">${escapeHtml(formatRp(report.payroll_expense_total + report.operational_expense_total))}</div>
      <div class="sub">Gaji: ${escapeHtml(formatRp(report.payroll_expense_total))} • OPEX: ${escapeHtml(formatRp(report.operational_expense_total))}</div>
    </div>
    <div class="kpi primary">
      <div class="lbl">Laba Bersih Operasional</div>
      <div class="val">${escapeHtml(formatRpSigned(report.net_operating_profit))}</div>
      <div class="sub">Net Margin: ${report.net_margin_pct}% • ${report.total_orders} Order Valid</div>
    </div>
  </div>

  <h2>1. Laporan Laba Rugi (Income Statement / P&amp;L)</h2>
  <table>
    <thead><tr><th>Uraian Akun</th><th>Catatan</th><th class="num">Nominal (Rp)</th></tr></thead>
    <tbody>
      <tr><td>Penjualan Kotor (Gross Sales)</td><td>${report.total_orders} pesanan valid</td><td class="num">${escapeHtml(formatRp(report.gross_sales))}</td></tr>
      <tr><td>(-) Diskon &amp; Promo</td><td>Potongan voucher/promo</td><td class="num neg">(${escapeHtml(formatRp(report.total_discounts))})</td></tr>
      <tr class="subtotal"><td>PENJUALAN BERSIH (NET SALES)</td><td>Di luar titipan pajak PBJT</td><td class="num">${escapeHtml(formatRp(report.net_sales))}</td></tr>
      <tr><td>(-) Harga Pokok Penjualan (HPP / COGS)</td><td>Akumulasi HPP resep menu terjual</td><td class="num neg">(${escapeHtml(formatRp(report.estimated_cogs))})</td></tr>
      <tr class="subtotal"><td>LABA KOTOR (GROSS PROFIT)</td><td>Gross Margin ${report.gross_margin_pct}%</td><td class="num">${escapeHtml(formatRpSigned(report.estimated_gross_profit))}</td></tr>
      <tr><td>(+) Pendapatan Service Charge</td><td>Biaya layanan</td><td class="num">${escapeHtml(formatRp(report.service_charge_total))}</td></tr>
      <tr><td>(-) Biaya MDR QRIS (Payment Gateway)</td><td>Tarif MDR Bank Indonesia</td><td class="num neg">(${escapeHtml(formatRp(report.total_mdr_fee))})</td></tr>
      <tr><td>(-) Beban Gaji &amp; Tunjangan Karyawan (Payroll)</td><td>Payroll Approved/Paid periode ini</td><td class="num neg">(${escapeHtml(formatRp(report.payroll_expense_total))})</td></tr>
      <tr><td>(-) Biaya Operasional Lain (OPEX)</td><td>${report.expenses.length} pos biaya operasional</td><td class="num neg">(${escapeHtml(formatRp(report.operational_expense_total))})</td></tr>
      <tr class="total"><td>LABA BERSIH OPERASIONAL (NET PROFIT)</td><td>Net Margin ${report.net_margin_pct}%</td><td class="num">${escapeHtml(formatRpSigned(report.net_operating_profit))}</td></tr>
    </tbody>
  </table>

  <div class="two-col">
    <div>
      <h2>2. Rekonsiliasi Kas &amp; Pajak</h2>
      <table>
        <tbody>
          <tr><td>Kas Masuk Terealisasi (Lunas)</td><td class="num"><strong>${escapeHtml(formatRp(report.cash_collected_total))}</strong></td></tr>
          <tr><td>Piutang Open Bill (Belum Lunas)</td><td class="num">${escapeHtml(formatRp(report.open_bill_receivable))}</td></tr>
          <tr><td>Titipan Pajak PBJT (Kewajiban Pemda)</td><td class="num"><strong>${escapeHtml(formatRp(report.pbjt_tax_total))}</strong></td></tr>
          <tr><td>Transaksi Void / Batal (${report.void_orders} order)</td><td class="num neg">${escapeHtml(formatRp(report.void_total_amount))}</td></tr>
        </tbody>
      </table>
    </div>
    <div>
      <h2>3. Penjualan per Kategori</h2>
      <table>
        <thead><tr><th>Kategori</th><th class="num">Qty</th><th class="num">Omzet</th><th class="num">Porsi</th></tr></thead>
        <tbody>
          ${report.category_sales
            .slice(0, 8)
            .map(
              (c) =>
                `<tr><td><strong>${escapeHtml(c.category)}</strong></td><td class="num">${c.qty_sold}</td><td class="num">${escapeHtml(formatRp(c.revenue))}</td><td class="num">${c.share_pct}%</td></tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
  </div>

  <h2>4. Rincian Transaksi Tercatat (${report.transactions.length} Order)</h2>
  <table>
    <thead>
      <tr><th>No. Order</th><th>Waktu</th><th>Meja / Mode</th><th>Ringkasan Item</th><th class="num">Total</th><th>Metode</th><th>Status</th></tr>
    </thead>
    <tbody>
      ${report.transactions
        .map(
          (t) =>
            `<tr><td><strong>${escapeHtml(t.order_number)}</strong></td><td>${escapeHtml(new Date(t.created_at).toLocaleString("id-ID", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}</td><td>${escapeHtml(t.table_label)}</td><td>${escapeHtml(t.items_summary)}</td><td class="num"><strong>${escapeHtml(formatRp(t.grand_total))}</strong></td><td>${escapeHtml(t.payment_method)}</td><td>${escapeHtml(t.order_status === "cancelled" ? "VOID" : t.payment_status.toUpperCase())}</td></tr>`
        )
        .join("")}
    </tbody>
  </table>

  <div class="sigs">
    <div class="sig-box">
      <div>Disiapkan oleh (Admin / Kasir),</div>
      <div class="sig-line">${escapeHtml(printedBy)}</div>
    </div>
    <div class="sig-box">
      <div>Diperiksa oleh,</div>
      <div class="sig-line">Manajer Operasional</div>
    </div>
    <div class="sig-box">
      <div>Disetujui oleh,</div>
      <div class="sig-line">Direktur / Owner ${escapeHtml(report.tenant_name)}</div>
    </div>
  </div>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  setTimeout(() => {
    win.focus();
    win.print();
  }, 350);
}

export default function AdminReportsPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Laporan Keuangan CMS & Export PDF/Excel"
    >
      {(session, logout) => (
        <AdminReportsContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

type ReportTab = "pnl" | "cash_shift" | "menu_cat" | "opex_payroll" | "tx_audit";

function AdminReportsContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState<string>("all");
  const [period, setPeriod] = useState<"today" | "7d" | "30d" | "month" | "all" | "custom">("month");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [activeTab, setActiveTab] = useState<ReportTab>("pnl");

  const [report, setReport] = useState<FinancialReportResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [menuQuery, setMenuQuery] = useState<string>("");
  const [txStatusFilter, setTxStatusFilter] = useState<"all" | "paid" | "pending" | "void">("all");

  // Quick Add Operational Expense State
  const [expCategory, setExpCategory] = useState("Listrik & Air");
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expSource, setExpSource] = useState("Kas Tunai");
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savingExp, setSavingExp] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ period });
      if (branchId !== "all") params.set("branch_id", branchId);
      if (period === "custom" && startDate) params.set("start_date", startDate);
      if (period === "custom" && endDate) params.set("end_date", endDate);

      const [repRes, setRes] = await Promise.all([
        authFetch<FinancialReportResponse>(`/admin/reports?${params.toString()}`),
        branches.length === 0
          ? authFetch<{ branches: Branch[] }>("/admin/settings")
          : Promise.resolve(null),
      ]);
      setReport(repRes);
      if (setRes?.branches) setBranches(setRes.branches);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [branchId, period, startDate, endDate, branches.length]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!expDesc.trim() || !Number(expAmount)) return;
    setSavingExp(true);
    try {
      await authFetch("/admin/expenses", {
        method: "POST",
        body: JSON.stringify({
          branch_id: branchId !== "all" ? branchId : null,
          category: expCategory,
          description: expDesc.trim(),
          amount: Number(expAmount),
          expense_date: expDate,
          payment_source: expSource,
        }),
      });
      setExpDesc("");
      setExpAmount("");
      setNotice({
        type: "ok",
        text: "Biaya operasional tercatat & langsung mengurangi Laba Bersih di Laporan Laba Rugi (P&L)!",
      });
      await loadReport();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal mencatat biaya operasional",
      });
    } finally {
      setSavingExp(false);
    }
  }

  async function handleDeleteExpense(id: string) {
    if (!window.confirm("Hapus catatan biaya operasional ini?")) return;
    try {
      await authFetch(`/admin/expenses/${id}`, { method: "DELETE" });
      setNotice({ type: "ok", text: "Catatan pengeluaran berhasil dihapus." });
      await loadReport();
    } catch {
      // ignore
    }
  }

  function handleExportExcel() {
    if (!report) return;
    const xml = buildMultiSheetExcelXml(report);
    const blob = new Blob(["\ufeff", xml], {
      type: "application/vnd.ms-excel;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `CMS-Laporan-Keuangan-${report.tenant_name.replace(/\s+/g, "-")}-${stamp}.xls`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleExportPdf() {
    if (!report) return;
    openExecutivePdfPrintWindow(report, session.user.full_name);
  }

  const filteredMenus = useMemo(() => {
    if (!report) return [];
    const q = menuQuery.trim().toLowerCase();
    return report.menu_sales.filter(
      (m) =>
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.sku.toLowerCase().includes(q)
    );
  }, [report, menuQuery]);

  const filteredTx = useMemo(() => {
    if (!report) return [];
    return report.transactions.filter((t) => {
      const isVoid = t.order_status === "cancelled" || t.order_status === "refunded";
      if (txStatusFilter === "void") return isVoid;
      if (txStatusFilter === "paid") return !isVoid && t.payment_status === "paid";
      if (txStatusFilter === "pending") return !isVoid && t.payment_status !== "paid";
      return true;
    });
  }, [report, txStatusFilter]);

  const totalPayAmount = Math.max(
    1,
    (report?.payment_methods || []).reduce((s, p) => s + p.total_amount, 0)
  );
  const maxTrendSales = Math.max(
    1,
    ...(report?.daily_trend || []).map((d) => d.net_sales)
  );

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Laporan Keuangan Eksekutif & Laba Rugi (P&L)"
      subtitle="100% transaksi nyata tanpa data simulasi — lengkap dengan HPP resep, pajak PBJT terpisah, pengeluaran operasional, payroll karyawan, audit void & export 5-sheet."
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={!report}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F855A] px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#276749] disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel (5 Sheet)
          </button>
          <button
            disabled={!report}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#DC5A3B] disabled:opacity-50"
          >
            <FileText className="h-4 w-4" />
            Cetak / PDF A4
          </button>
        </div>
      }
    >
      {/* Floating Toast */}
      {notice && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-2xl border-2 px-4 py-3.5 text-xs font-extrabold shadow-2xl ${
            notice.type === "ok"
              ? "border-[#5D9668] bg-[#1F3A2B] text-white"
              : "border-[#DC2626] bg-[#991B1B] text-white"
          }`}
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#86EFAC]" />
          <p className="flex-1 leading-snug text-white">{notice.text}</p>
          <button type="button" onClick={() => setNotice(null)} className="p-0.5 text-white/80">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Bar + Custom Date Range Picker */}
      <div className="mb-5 space-y-3 rounded-2xl border-2 border-[#B8DABF] bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-extrabold text-[#477A52]">
              <Calendar className="h-4 w-4" />
              Periode:
            </span>
            {[
              { id: "today", label: "Hari Ini" },
              { id: "7d", label: "7 Hari" },
              { id: "30d", label: "30 Hari" },
              { id: "month", label: "Bulan Ini" },
              { id: "all", label: "Semua" },
              { id: "custom", label: "Pilih Tanggal" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() =>
                  setPeriod(p.id as "today" | "7d" | "30d" | "month" | "all" | "custom")
                }
                className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                  period === p.id
                    ? "bg-[#5D9668] text-white shadow-xs"
                    : "border border-[#DCE7DD] bg-[#FDFCF6] text-[#5C7265] hover:bg-[#E5F3E7]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#5D9668]" />
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3 py-1.5 text-xs font-extrabold text-[#1F3A2B]"
            >
              <option value="all">Semua Cabang ({branches.length || 3} Outlet)</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.city})
                </option>
              ))}
            </select>
          </div>
        </div>

        {period === "custom" && (
          <div className="flex flex-wrap items-end gap-3 border-t border-[#DCE7DD] pt-3 text-xs">
            <label className="font-bold">
              Dari Tanggal
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 block rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-1.5 font-bold"
              />
            </label>
            <label className="font-bold">
              Sampai Tanggal
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 block rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-1.5 font-bold"
              />
            </label>
            <button
              type="button"
              onClick={loadReport}
              className="rounded-xl bg-[#EE6C4D] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#DC5A3B]"
            >
              Terapkan Periode
            </button>
          </div>
        )}
      </div>

      {loading || !report ? (
        <div className="rounded-2xl border-2 border-[#B8DABF] bg-white p-12 text-center text-sm font-bold text-[#5C7265]">
          Menghitung laporan keuangan &amp; rekonsiliasi akuntansi real-time...
        </div>
      ) : (
        <div className="space-y-5">
          {/* 4 Executive P&L KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border-2 border-[#EE6C4D]/40 bg-gradient-to-br from-[#FFF6F3] to-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2410C]">
                  Penjualan Bersih (Net Sales)
                </p>
                <TrendingUp className="h-4 w-4 text-[#EE6C4D]" />
              </div>
              <p className="font-display tabular-nums mt-2 text-2xl font-extrabold text-[#1F3A2B]">
                {formatRp(report.net_sales)}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#5C7265]">
                Gross: {formatRp(report.gross_sales)} • Diskon:{" "}
                {formatRp(report.total_discounts)}
              </p>
            </div>

            <div className="rounded-2xl border-2 border-[#B8DABF] bg-gradient-to-br from-[#E5F3E7]/80 to-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#2F855A]">
                  Laba Kotor (Gross Profit)
                </p>
                <span className="rounded-full bg-[#2F855A] px-2 py-0.5 text-[10px] font-extrabold text-white">
                  Margin {report.gross_margin_pct}%
                </span>
              </div>
              <p className="font-display tabular-nums mt-2 text-2xl font-extrabold text-[#1F3A2B]">
                {formatRpSigned(report.estimated_gross_profit)}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#5C7265]">
                HPP Bahan (BOM): {formatRp(report.estimated_cogs)}
              </p>
            </div>

            <div className="rounded-2xl border-2 border-[#F5DF98] bg-gradient-to-br from-[#FEF5D4]/80 to-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#92400E]">
                  Beban Gaji &amp; Operasional
                </p>
                <Wallet className="h-4 w-4 text-[#B45309]" />
              </div>
              <p className="font-display tabular-nums mt-2 text-2xl font-extrabold text-[#1F3A2B]">
                {formatRp(report.payroll_expense_total + report.operational_expense_total)}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#5C7265]">
                Payroll: {formatRp(report.payroll_expense_total)} • OPEX:{" "}
                {formatRp(report.operational_expense_total)}
              </p>
            </div>

            <div className="rounded-2xl border-2 border-[#5D9668] bg-gradient-to-br from-[#E3F0FB]/80 to-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#1D4ED8]">
                  Laba Bersih Operasional
                </p>
                {report.net_operating_profit >= 0 ? (
                  <span className="rounded-full bg-[#5D9668] px-2 py-0.5 text-[10px] font-extrabold text-white">
                    Net {report.net_margin_pct}%
                  </span>
                ) : (
                  <TrendingDown className="h-4 w-4 text-[#DC2626]" />
                )}
              </div>
              <p
                className={`font-display tabular-nums mt-2 text-2xl font-extrabold ${
                  report.net_operating_profit >= 0 ? "text-[#1F3A2B]" : "text-[#DC2626]"
                }`}
              >
                {formatRpSigned(report.net_operating_profit)}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#5C7265]">
                {report.total_orders} order valid • Avg Struk{" "}
                <strong>{formatRp(report.average_ticket)}</strong>
              </p>
            </div>
          </div>

          {/* Executive Section Tabs */}
          <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-[#DCE7DD] bg-white p-1.5 shadow-2xs">
            {[
              { id: "pnl", label: "Ringkasan & Laba Rugi (P&L)", icon: BarChart3 },
              { id: "cash_shift", label: "Arus Kas, Pajak & Shift", icon: CreditCard },
              { id: "menu_cat", label: "Menu & Kategori", icon: Layers },
              { id: "opex_payroll", label: "Pengeluaran & Gaji", icon: Wallet },
              { id: "tx_audit", label: `Transaksi & Void (${report.transactions.length})`, icon: Receipt },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id as ReportTab)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  activeTab === id
                    ? "bg-[#5D9668] text-white shadow-xs"
                    : "text-[#5C7265] hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          {/* TAB 1: Ringkasan & Laporan Laba Rugi (P&L) */}
          {activeTab === "pnl" && (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Formal P&L Statement Waterfall */}
              <section className="rounded-2xl border-2 border-[#B8DABF] bg-white p-5 shadow-2xs lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE7DD] pb-3">
                  <div>
                    <h2 className="font-display text-base font-extrabold">
                      Laporan Laba Rugi (Income Statement / P&amp;L)
                    </h2>
                    <p className="text-[11px] text-[#5C7265]">
                      Periode: {report.period_label} • Akuntansi 100% Transaksi Nyata
                    </p>
                  </div>
                  <span className="rounded-full bg-[#E5F3E7] px-3 py-1 text-[10px] font-extrabold text-[#2F855A]">
                    PBJT Dipisahkan sbg Pajak
                  </span>
                </div>

                <div className="mt-3 divide-y divide-[#DCE7DD] text-xs">
                  <div className="flex justify-between py-2.5">
                    <span>1. Penjualan Kotor (Gross Sales)</span>
                    <span className="tabular-nums font-bold">{formatRp(report.gross_sales)}</span>
                  </div>
                  <div className="flex justify-between py-2.5 text-[#DC2626]">
                    <span>2. (−) Diskon &amp; Voucher Promo</span>
                    <span className="tabular-nums font-bold">
                      ({formatRp(report.total_discounts)})
                    </span>
                  </div>
                  <div className="flex justify-between rounded-xl bg-[#FDFCF6] px-3 py-2.5 font-extrabold">
                    <span>3. (=) PENJUALAN BERSIH (NET SALES)</span>
                    <span className="tabular-nums">{formatRp(report.net_sales)}</span>
                  </div>
                  <div className="flex justify-between py-2.5 text-[#DC2626]">
                    <span>4. (−) HPP Bahan Baku (COGS Resep BOM)</span>
                    <span className="tabular-nums font-bold">
                      ({formatRp(report.estimated_cogs)})
                    </span>
                  </div>
                  <div className="flex justify-between rounded-xl bg-[#E5F3E7]/60 px-3 py-2.5 font-extrabold">
                    <span>5. (=) LABA KOTOR (Margin {report.gross_margin_pct}%)</span>
                    <span className="tabular-nums text-[#2F855A]">
                      {formatRpSigned(report.estimated_gross_profit)}
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span>6. (+) Pendapatan Service Charge</span>
                    <span className="tabular-nums font-bold">
                      {formatRp(report.service_charge_total)}
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5 text-[#DC2626]">
                    <span>7. (−) Biaya MDR QRIS (Payment Gateway)</span>
                    <span className="tabular-nums font-bold">
                      ({formatRp(report.total_mdr_fee)})
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5 text-[#DC2626]">
                    <span>
                      8. (−) Beban Gaji Karyawan (Payroll Approved/Paid)
                      {report.payroll_draft_total > 0 && (
                        <span className="ml-1.5 text-[10px] text-[#5C7265]">
                          (Draft: {formatRp(report.payroll_draft_total)})
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums font-bold">
                      ({formatRp(report.payroll_expense_total)})
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5 text-[#DC2626]">
                    <span>9. (−) Biaya Operasional Lain ({report.expenses.length} pos OPEX)</span>
                    <span className="tabular-nums font-bold">
                      ({formatRp(report.operational_expense_total)})
                    </span>
                  </div>
                  <div className="mt-2 flex justify-between rounded-2xl border-2 border-[#5D9668] bg-[#E5F3E7] px-4 py-3 text-sm font-extrabold">
                    <span>10. (=) LABA BERSIH OPERASIONAL</span>
                    <span
                      className={`tabular-nums ${
                        report.net_operating_profit >= 0 ? "text-[#1F3A2B]" : "text-[#DC2626]"
                      }`}
                    >
                      {formatRpSigned(report.net_operating_profit)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Right Column: Daily Trend Chart + Order Types */}
              <div className="space-y-5 lg:col-span-5">
                <section className="rounded-2xl border-2 border-[#B7D5F0] bg-white p-5 shadow-2xs">
                  <h2 className="font-display text-base font-extrabold">
                    Tren Omzet Bersih Harian
                  </h2>
                  <p className="text-[11px] text-[#5C7265]">
                    Perbandingan omzet bersih &amp; laba kotor per tanggal
                  </p>
                  {report.daily_trend.length === 0 ? (
                    <p className="mt-6 rounded-xl bg-[#FDFCF6] p-6 text-center text-xs text-[#5C7265]">
                      Belum ada transaksi pada rentang tanggal ini.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {report.daily_trend.slice(-7).map((pt) => {
                        const pct = Math.max(6, Math.round((pt.net_sales / maxTrendSales) * 100));
                        return (
                          <div key={pt.date} className="space-y-1 text-xs">
                            <div className="flex justify-between font-bold">
                              <span>
                                {pt.date}{" "}
                                <span className="text-[10px] text-[#5C7265]">
                                  ({pt.orders} trx)
                                </span>
                              </span>
                              <span className="tabular-nums font-extrabold">
                                {formatRp(pt.net_sales)}
                              </span>
                            </div>
                            <div className="h-2.5 overflow-hidden rounded-full bg-[#E5F3E7]">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#5D9668] to-[#EE6C4D]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border-2 border-[#F5DF98] bg-white p-5 shadow-2xs">
                  <h2 className="font-display text-base font-extrabold">
                    Distribusi Tipe Layanan
                  </h2>
                  <div className="mt-3 space-y-2.5">
                    {report.order_types.map((ot) => (
                      <div
                        key={ot.order_type}
                        className="flex items-center justify-between rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-extrabold">{ot.label}</p>
                          <p className="text-[10px] text-[#5C7265]">{ot.count} pesanan</p>
                        </div>
                        <span className="tabular-nums font-extrabold text-[#477A52]">
                          {formatRp(ot.total_amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* TAB 2: Arus Kas, Pajak PBJT & Rekonsiliasi Shift Kasir */}
          {activeTab === "cash_shift" && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border-2 border-[#B8DABF] bg-white p-4">
                  <p className="text-[10px] font-extrabold uppercase text-[#5C7265]">
                    Kas Masuk Terealisasi (Lunas)
                  </p>
                  <p className="font-display tabular-nums mt-1 text-xl font-extrabold text-[#2F855A]">
                    {formatRp(report.cash_collected_total)}
                  </p>
                  <p className="text-[11px] text-[#5C7265]">{report.paid_orders} transaksi lunas</p>
                </div>
                <div className="rounded-2xl border-2 border-[#F5DF98] bg-white p-4">
                  <p className="text-[10px] font-extrabold uppercase text-[#5C7265]">
                    Piutang Open Bill (Belum Bayar)
                  </p>
                  <p className="font-display tabular-nums mt-1 text-xl font-extrabold text-[#B45309]">
                    {formatRp(report.open_bill_receivable)}
                  </p>
                  <p className="text-[11px] text-[#5C7265]">{report.unpaid_orders} meja berjalan</p>
                </div>
                <div className="rounded-2xl border-2 border-[#B7D5F0] bg-white p-4">
                  <p className="text-[10px] font-extrabold uppercase text-[#5C7265]">
                    Titipan Pajak PBJT (Kewajiban Pemda)
                  </p>
                  <p className="font-display tabular-nums mt-1 text-xl font-extrabold text-[#1D4ED8]">
                    {formatRp(report.pbjt_tax_total)}
                  </p>
                  <p className="text-[11px] text-[#5C7265]">Dipisahkan dari Omzet Bersih</p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-2xl border-2 border-[#B8DABF] bg-white p-5">
                  <h2 className="font-display text-base font-extrabold">
                    Komposisi Metode Pembayaran
                  </h2>
                  <div className="mt-4 space-y-3.5">
                    {report.payment_methods.map((pm) => {
                      const pct = Math.round((pm.total_amount / totalPayAmount) * 100);
                      return (
                        <div key={pm.method} className="space-y-1.5 text-xs">
                          <div className="flex justify-between font-bold">
                            <span>
                              {pm.method} ({pm.count} trx)
                            </span>
                            <span className="tabular-nums font-extrabold">
                              {formatRp(pm.total_amount)} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2.5 overflow-hidden rounded-full bg-[#E5F3E7]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#5D9668] to-[#EE6C4D]"
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-2xl border-2 border-[#B7D5F0] bg-white p-5">
                  <h2 className="font-display mb-3 text-base font-extrabold">
                    Rekonsiliasi Tutup Shift Kasir (Selisih Kas)
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DCE7DD] text-[10px] uppercase text-[#5C7265]">
                          <th className="py-2 pr-2">Kasir</th>
                          <th className="py-2 text-right">Kas Sistem</th>
                          <th className="py-2 text-right">Kas Fisik</th>
                          <th className="py-2 text-right">Selisih</th>
                          <th className="py-2 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DCE7DD]">
                        {report.shift_reconciliations.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 pr-2 font-bold">{s.cashier_name}</td>
                            <td className="tabular-nums py-2.5 text-right">
                              {formatRp(s.expected_cash)}
                            </td>
                            <td className="tabular-nums py-2.5 text-right">
                              {s.actual_cash !== null && s.actual_cash !== undefined
                                ? formatRp(s.actual_cash)
                                : "Berjalan"}
                            </td>
                            <td
                              className={`tabular-nums py-2.5 text-right font-extrabold ${
                                s.variance === 0
                                  ? "text-[#2F855A]"
                                  : "text-[#DC2626]"
                              }`}
                            >
                              {formatRpSigned(s.variance)}
                            </td>
                            <td className="py-2.5 text-center uppercase">
                              <span className="rounded-full bg-[#E5F3E7] px-2 py-0.5 text-[10px] font-extrabold text-[#2F855A]">
                                {s.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* TAB 3: Menu & Kategori */}
          {activeTab === "menu_cat" && (
            <div className="space-y-5">
              <section className="rounded-2xl border-2 border-[#F5DF98] bg-white p-5">
                <h2 className="font-display mb-3 text-base font-extrabold">
                  Kontribusi Penjualan per Kategori (Kopi, Makanan, Fasilitas &amp; Karaoke)
                </h2>
                {report.category_sales.length === 0 ? (
                  <p className="text-xs text-[#5C7265]">Belum ada penjualan menu pada periode ini.</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {report.category_sales.map((c) => (
                      <div
                        key={c.category}
                        className="rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <p className="font-extrabold">{c.category}</p>
                          <span className="rounded-full bg-[#E5F3E7] px-2 py-0.5 text-[10px] font-extrabold text-[#2F855A]">
                            {c.share_pct}%
                          </span>
                        </div>
                        <p className="font-display tabular-nums mt-1.5 text-base font-extrabold text-[#EE6C4D]">
                          {formatRp(c.revenue)}
                        </p>
                        <p className="text-[11px] text-[#5C7265]">
                          {c.qty_sold} terjual • Laba Kotor {formatRp(c.gross_profit)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border-2 border-[#B8DABF] bg-white p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display flex items-center gap-2 text-base font-extrabold">
                    <UtensilsCrossed className="h-4 w-4 text-[#5D9668]" />
                    Rincian Penjualan &amp; Profitabilitas per Menu ({filteredMenus.length})
                  </h2>
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#5C7265]" />
                    <input
                      value={menuQuery}
                      onChange={(e) => setMenuQuery(e.target.value)}
                      placeholder="Cari menu / kategori..."
                      className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] py-2 pl-8 pr-3 text-xs"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b-2 border-[#DCE7DD] bg-[#FDFCF6] text-[10px] uppercase text-[#5C7265]">
                        <th className="px-3 py-2.5">Menu</th>
                        <th className="px-3 py-2.5">Kategori</th>
                        <th className="px-3 py-2.5 text-right">Qty</th>
                        <th className="px-3 py-2.5 text-right">Omzet</th>
                        <th className="px-3 py-2.5 text-right">Laba Kotor</th>
                        <th className="px-3 py-2.5 text-right">Margin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE7DD]">
                      {filteredMenus.map((m) => (
                        <tr key={m.menu_id} className="hover:bg-[#FDFCF6]">
                          <td className="px-3 py-2.5 font-extrabold">{m.name}</td>
                          <td className="px-3 py-2.5 text-[#5C7265]">{m.category}</td>
                          <td className="tabular-nums px-3 py-2.5 text-right font-bold">
                            {m.qty_sold}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right font-bold">
                            {formatRp(m.gross_revenue)}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right font-extrabold text-[#2F855A]">
                            {formatRp(m.gross_profit)}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right font-extrabold">
                            {m.margin_pct}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: Pengeluaran Operasional (OPEX) & Beban Payroll Karyawan */}
          {activeTab === "opex_payroll" && (
            <div className="grid gap-6 lg:grid-cols-12">
              <section className="rounded-2xl border-2 border-[#B8DABF] bg-white p-5 lg:col-span-5">
                <h2 className="font-display text-base font-extrabold">
                  Catat Pengeluaran Operasional (OPEX)
                </h2>
                <p className="text-xs text-[#5C7265]">
                  Otomatis terhitung dalam Laporan Laba Rugi (P&amp;L) periode terpilih
                </p>
                <form onSubmit={handleAddExpense} className="mt-4 space-y-3 text-xs">
                  <label className="block font-bold">
                    Kategori Biaya
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-bold"
                    >
                      <option value="Listrik & Air">Listrik &amp; Air</option>
                      <option value="Sewa Tempat">Sewa Tempat</option>
                      <option value="Belanja Bahan">Belanja Bahan &amp; Kemasan</option>
                      <option value="Internet & IT">Internet &amp; IT</option>
                      <option value="Pemeliharaan">Pemeliharaan Mesin &amp; Ruangan</option>
                      <option value="Marketing">Marketing &amp; Event</option>
                      <option value="Lainnya">Biaya Operasional Lainnya</option>
                    </select>
                  </label>
                  <label className="block font-bold">
                    Keterangan Pengeluaran *
                    <input
                      required
                      value={expDesc}
                      onChange={(e) => setExpDesc(e.target.value)}
                      placeholder="Mis. Isi Gas LPG 12kg / Beli Es Batu / Token Listrik"
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block font-bold">
                      Nominal (Rp) *
                      <input
                        required
                        type="number"
                        min={1000}
                        value={expAmount}
                        onChange={(e) => setExpAmount(e.target.value)}
                        className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-extrabold"
                      />
                    </label>
                    <label className="block font-bold">
                      Tanggal
                      <input
                        type="date"
                        value={expDate}
                        onChange={(e) => setExpDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                      />
                    </label>
                  </div>
                  <label className="block font-bold">
                    Sumber Dana
                    <select
                      value={expSource}
                      onChange={(e) => setExpSource(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-bold"
                    >
                      <option value="Kas Tunai">Kas Tunai</option>
                      <option value="Transfer Bank">Transfer Bank</option>
                      <option value="QRIS / E-Wallet">QRIS / E-Wallet</option>
                    </select>
                  </label>
                  <button
                    disabled={savingExp}
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#EE6C4D] py-2.5 text-xs font-extrabold text-white hover:bg-[#DC5A3B] disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" />
                    {savingExp ? "Menyimpan..." : "Simpan Pengeluaran ke P&L"}
                  </button>
                </form>
              </section>

              <div className="space-y-5 lg:col-span-7">
                <section className="rounded-2xl border-2 border-[#F5DF98] bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-extrabold">
                      Daftar Biaya Operasional ({report.expenses.length})
                    </h2>
                    <span className="tabular-nums text-sm font-extrabold text-[#DC2626]">
                      Total: {formatRp(report.operational_expense_total)}
                    </span>
                  </div>
                  <div className="mt-3 space-y-2">
                    {report.expenses.length === 0 ? (
                      <p className="rounded-xl bg-[#FDFCF6] p-4 text-center text-xs text-[#5C7265]">
                        Belum ada catatan biaya operasional di periode ini.
                      </p>
                    ) : (
                      report.expenses.map((e) => (
                        <div
                          key={e.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-extrabold">
                              [{e.category}] {e.description}
                            </p>
                            <p className="text-[10px] text-[#5C7265]">
                              {e.expense_date} • {e.payment_source} • oleh {e.recorded_by}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="tabular-nums font-extrabold text-[#DC2626]">
                              {formatRp(e.amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(e.id)}
                              className="rounded-lg p-1 text-[#5C7265] hover:bg-[#FCE4E4] hover:text-[#DC2626]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section className="rounded-2xl border-2 border-[#B7D5F0] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display flex items-center gap-2 text-base font-extrabold">
                      <Users className="h-4 w-4 text-[#1D4ED8]" />
                      Integrasi Beban Payroll Karyawan
                    </h2>
                    <Link
                      href="/dashboard/employees"
                      className="rounded-xl bg-[#E3F0FB] px-3 py-1.5 text-[11px] font-extrabold text-[#1D4ED8] hover:brightness-95"
                    >
                      Buka Modul Gaji →
                    </Link>
                  </div>
                  <div className="mt-3 space-y-2">
                    {report.payroll_runs_summary.map((pr) => (
                      <div
                        key={pr.id}
                        className="flex items-center justify-between rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-extrabold">{pr.period_label}</p>
                          <p className="text-[10px] text-[#5C7265]">
                            {pr.total_employees} karyawan • {pr.payment_method}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="tabular-nums font-extrabold">
                            {formatRp(pr.total_net_pay)}
                          </p>
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase ${
                              pr.status === "paid"
                                ? "bg-[#E5F3E7] text-[#2F855A]"
                                : pr.status === "approved"
                                ? "bg-[#E3F0FB] text-[#1D4ED8]"
                                : "bg-[#FEF5D4] text-[#92400E]"
                            }`}
                          >
                            {pr.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* TAB 5: Rincian Transaksi, Audit Void & Stok Kritis */}
          {activeTab === "tx_audit" && (
            <div className="space-y-5">
              <section className="rounded-2xl border-2 border-[#B8DABF] bg-white p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-extrabold">
                    Rincian Transaksi Real ({filteredTx.length})
                  </h2>
                  <div className="flex gap-1.5 text-[11px] font-extrabold">
                    {[
                      { id: "all", label: "Semua" },
                      { id: "paid", label: `Lunas (${report.paid_orders})` },
                      { id: "pending", label: `Open Bill (${report.unpaid_orders})` },
                      { id: "void", label: `Void (${report.void_orders})` },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setTxStatusFilter(t.id as "all" | "paid" | "pending" | "void")
                        }
                        className={`rounded-xl px-3 py-1 ${
                          txStatusFilter === t.id
                            ? "bg-[#5D9668] text-white"
                            : "bg-[#E5F3E7] text-[#1F3A2B]"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b-2 border-[#DCE7DD] bg-[#FDFCF6] text-[10px] uppercase text-[#5C7265]">
                        <th className="px-3 py-2.5">Order</th>
                        <th className="px-3 py-2.5">Meja / Mode</th>
                        <th className="px-3 py-2.5">Item</th>
                        <th className="px-3 py-2.5 text-right">Subtotal</th>
                        <th className="px-3 py-2.5 text-right">PBJT</th>
                        <th className="px-3 py-2.5 text-right">Total</th>
                        <th className="px-3 py-2.5">Bayar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE7DD]">
                      {filteredTx.map((tx) => (
                        <tr key={tx.id} className="hover:bg-[#FDFCF6]">
                          <td className="px-3 py-2.5 font-extrabold">
                            {tx.order_number}
                            <span className="block text-[10px] font-normal text-[#5C7265]">
                              {new Date(tx.created_at).toLocaleString("id-ID", {
                                day: "2-digit",
                                month: "2-digit",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            {tx.table_label}
                            <span className="block text-[10px] text-[#5C7265]">
                              {tx.order_type}
                            </span>
                          </td>
                          <td className="max-w-xs truncate px-3 py-2.5 text-[#5C7265]">
                            {tx.items_summary}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right">
                            {formatRp(tx.subtotal)}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right text-[#5C7265]">
                            {formatRp(tx.pbjt_tax)}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right font-extrabold">
                            {formatRp(tx.grand_total)}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                tx.order_status === "cancelled"
                                  ? "bg-[#FCE4E4] text-[#DC2626]"
                                  : tx.payment_status === "paid"
                                  ? "bg-[#E5F3E7] text-[#2F855A]"
                                  : "bg-[#FEF5D4] text-[#92400E]"
                              }`}
                            >
                              {tx.order_status === "cancelled"
                                ? "VOID"
                                : tx.payment_method}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {report.void_audit_rows.length > 0 && (
                <section className="rounded-2xl border-2 border-[#F3BFC2] bg-[#FCE4E4]/40 p-5">
                  <h2 className="font-display flex items-center gap-2 text-base font-extrabold text-[#DC2626]">
                    <ShieldAlert className="h-4 w-4" />
                    Audit Transaksi Void / Dibatalkan ({report.void_audit_rows.length} Order •{" "}
                    {formatRp(report.void_total_amount)})
                  </h2>
                  <div className="mt-3 space-y-2">
                    {report.void_audit_rows.map((v, i) => (
                      <div
                        key={i}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F3BFC2] bg-white px-3.5 py-2 text-xs"
                      >
                        <div>
                          <strong>{v.order_number}</strong> • {v.table_label} • {v.items_summary}
                        </div>
                        <span className="tabular-nums font-extrabold text-[#DC2626]">
                          {formatRp(v.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {report.low_stock_items.length > 0 && (
                <section className="rounded-2xl border-2 border-[#F5DF98] bg-white p-5">
                  <h2 className="font-display flex items-center gap-2 text-base font-extrabold text-[#92400E]">
                    <AlertTriangle className="h-4 w-4" />
                    Peringatan Bahan Baku Menipis ({report.low_stock_items.length})
                  </h2>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {report.low_stock_items.map((st, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-[#F5DF98] bg-[#FEF5D4]/50 p-3 text-xs"
                      >
                        <p className="font-extrabold">{st.ingredient_name}</p>
                        <p className="text-[11px] text-[#5C7265]">
                          Sisa: <strong>{st.current_stock.toFixed(0)}</strong> / Min:{" "}
                          {st.min_threshold.toFixed(0)} {st.unit}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
