"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Calendar,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Receipt,
  Search,
  TrendingUp,
  UtensilsCrossed,
} from "lucide-react";
import { authFetch, formatRp } from "@/lib/api";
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
  branch_label: string;
  period_code: string;
  period_label: string;
  gross_sales: number;
  total_discounts: number;
  net_sales: number;
  service_charge_total: number;
  pbjt_tax_total: number;
  total_mdr_fee: number;
  estimated_cogs: number;
  estimated_gross_profit: number;
  gross_margin_pct: number;
  total_orders: number;
  paid_orders: number;
  unpaid_orders: number;
  void_orders: number;
  average_ticket: number;
  payment_methods: PaymentMethodBreakdown[];
  order_types: OrderTypeBreakdown[];
  branches: BranchPerformance[];
  menu_sales: ReportMenuRow[];
  transactions: ReportTransactionRow[];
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

function buildMultiSheetExcelXml(report: FinancialReportResponse): string {
  const cell = (val: string | number, style?: string, type?: "String" | "Number") => {
    const t = type || (typeof val === "number" ? "Number" : "String");
    const st = style ? ` ss:StyleID="${style}"` : "";
    return `<Cell${st}><Data ss:Type="${t}">${escapeXml(val)}</Data></Cell>`;
  };
  const row = (cells: string[]) => `<Row>${cells.join("")}</Row>`;

  const dateStr = new Date(report.generated_at).toLocaleString("id-ID");

  // Sheet 1: Ringkasan Keuangan
  const s1Rows = [
    row([cell(`LAPORAN KEUANGAN EKSEKUTIF — ${report.tenant_name.toUpperCase()}`, "Title")]),
    row([cell(`Cabang: ${report.branch_label} | Periode: ${report.period_label} | Dicetak: ${dateStr}`, "Sub")]),
    row([]),
    row([cell("Indikator Keuangan", "Hdr"), cell("Nilai", "Hdr")]),
    row([cell("Penjualan Kotor (Gross Sales)"), cell(report.gross_sales, "Cur", "Number")]),
    row([cell("Total Diskon & Promo"), cell(report.total_discounts, "Cur", "Number")]),
    row([cell("Omzet Bersih (Net Sales)", "Bold"), cell(report.net_sales, "CurBold", "Number")]),
    row([cell("Estimasi HPP Bahan (COGS)"), cell(report.estimated_cogs, "Cur", "Number")]),
    row([cell("Biaya MDR QRIS (BI)"), cell(report.total_mdr_fee, "Cur", "Number")]),
    row([cell(`Estimasi Laba Kotor (Margin ${report.gross_margin_pct}%)`, "Bold"), cell(report.estimated_gross_profit, "CurBold", "Number")]),
    row([cell("Total Service Charge"), cell(report.service_charge_total, "Cur", "Number")]),
    row([cell("Total Pajak PBJT"), cell(report.pbjt_tax_total, "Cur", "Number")]),
    row([cell("Total Transaksi Valid"), cell(report.total_orders, "Num", "Number")]),
    row([cell("Transaksi Lunas"), cell(report.paid_orders, "Num", "Number")]),
    row([cell("Transaksi Belum Lunas (Open Bill)"), cell(report.unpaid_orders, "Num", "Number")]),
    row([cell("Transaksi Void / Batal"), cell(report.void_orders, "Num", "Number")]),
    row([cell("Rata-rata Nilai Struk (Avg Ticket)"), cell(report.average_ticket, "Cur", "Number")]),
    row([]),
    row([cell("Metode Pembayaran", "Hdr"), cell("Jumlah Transaksi", "Hdr"), cell("Total Nominal (Rp)", "Hdr"), cell("Biaya MDR (Rp)", "Hdr")]),
    ...report.payment_methods.map((p) =>
      row([
        cell(p.method),
        cell(p.count, "Num", "Number"),
        cell(p.total_amount, "Cur", "Number"),
        cell(p.mdr_fee, "Cur", "Number"),
      ])
    ),
    row([]),
    row([cell("Tipe Pesanan", "Hdr"), cell("Jumlah Order", "Hdr"), cell("Total Nominal (Rp)", "Hdr")]),
    ...report.order_types.map((t) =>
      row([
        cell(t.label),
        cell(t.count, "Num", "Number"),
        cell(t.total_amount, "Cur", "Number"),
      ])
    ),
  ];

  // Sheet 2: Rincian Transaksi
  const s2Rows = [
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
      cell("Pembayaran", "Hdr"),
      cell("Status Bayar", "Hdr"),
      cell("Status Dapur", "Hdr"),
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

  // Sheet 3: Performa Menu & Laba
  const s3Rows = [
    row([
      cell("SKU", "Hdr"),
      cell("Nama Menu", "Hdr"),
      cell("Kategori", "Hdr"),
      cell("Qty Terjual", "Hdr"),
      cell("Harga Jual", "Hdr"),
      cell("HPP / Porsi", "Hdr"),
      cell("Total Omzet", "Hdr"),
      cell("Estimasi Laba Kotor", "Hdr"),
      cell("Margin (%)", "Hdr"),
    ]),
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

  // Sheet 4: Performa Cabang & Stok Kritis
  const s4Rows = [
    row([
      cell("Cabang", "Hdr"),
      cell("Kota", "Hdr"),
      cell("Kasir Aktif", "Hdr"),
      cell("Omzet Periode", "Hdr"),
      cell("Jumlah Transaksi", "Hdr"),
      cell("Meja Terisi", "Hdr"),
      cell("Total Meja", "Hdr"),
      cell("Stok Kritis", "Hdr"),
    ]),
    ...report.branches.map((b) =>
      row([
        cell(b.branch_name, "Bold"),
        cell(b.city),
        cell(b.active_cashier),
        cell(b.revenue_today, "CurBold", "Number"),
        cell(b.transactions_today, "Num", "Number"),
        cell(b.occupied_tables, "Num", "Number"),
        cell(b.total_tables, "Num", "Number"),
        cell(b.critical_stock_count, "Num", "Number"),
      ])
    ),
    row([]),
    row([cell("BAHAN BAKU MENIPIS / KRITIS", "Title")]),
    row([
      cell("Cabang", "Hdr"),
      cell("Nama Bahan", "Hdr"),
      cell("Sisa Stok", "Hdr"),
      cell("Batas Minimum", "Hdr"),
      cell("Satuan", "Hdr"),
      cell("Harga Satuan", "Hdr"),
    ]),
    ...report.low_stock_items.map((s) =>
      row([
        cell(s.branch_name),
        cell(s.ingredient_name, "Bold"),
        cell(Number(s.current_stock.toFixed(1)), "Num", "Number"),
        cell(Number(s.min_threshold.toFixed(1)), "Num", "Number"),
        cell(s.unit),
        cell(s.unit_cost, "Cur", "Number"),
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
  <Style ss:ID="Hdr"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#477A52" ss:Pattern="Solid"/></Style>
  <Style ss:ID="Bold"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1F3A2B"/></Style>
  <Style ss:ID="Num"><NumberFormat ss:Format="#,##0"/></Style>
  <Style ss:ID="Cur"><NumberFormat ss:Format="&quot;Rp&quot;#,##0"/></Style>
  <Style ss:ID="CurBold"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1F3A2B"/><Interior ss:Color="#E5F3E7" ss:Pattern="Solid"/><NumberFormat ss:Format="&quot;Rp&quot;#,##0"/></Style>
 </Styles>
 <Worksheet ss:Name="Ringkasan Keuangan"><Table ss:DefaultColumnWidth="170">${s1Rows.join("")}</Table></Worksheet>
 <Worksheet ss:Name="Rincian Transaksi"><Table ss:DefaultColumnWidth="120">${s2Rows.join("")}</Table></Worksheet>
 <Worksheet ss:Name="Performa Menu"><Table ss:DefaultColumnWidth="125">${s3Rows.join("")}</Table></Worksheet>
 <Worksheet ss:Name="Cabang &amp; Stok"><Table ss:DefaultColumnWidth="135">${s4Rows.join("")}</Table></Worksheet>
</Workbook>`;
}

function openExecutivePdfPrintWindow(
  report: FinancialReportResponse,
  printedBy: string
) {
  const win = window.open("", "_blank", "width=1024,height=800");
  if (!win) {
    window.alert("Pop-up diblokir browser. Izinkan pop-up untuk mengekspor Laporan PDF A4.");
    return;
  }

  const printedAt = new Date(report.generated_at).toLocaleString("id-ID", {
    dateStyle: "full",
    timeStyle: "short",
  });

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Laporan Eksekutif — ${escapeHtml(report.tenant_name)} (${escapeHtml(report.period_label)})</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, -apple-system, sans-serif; color: #1F3A2B; margin: 0; padding: 0; background: #fff; font-size: 11px; line-height: 1.45; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #477A52; padding-bottom: 12px; margin-bottom: 16px; }
  .brand h1 { margin: 0; font-size: 20px; color: #1F3A2B; letter-spacing: -0.02em; }
  .brand p { margin: 2px 0 0; color: #5C7265; font-size: 11px; }
  .meta { text-align: right; font-size: 10px; color: #5C7265; }
  .meta strong { color: #1F3A2B; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
  .kpi { border: 1.5px solid #B8DABF; background: #F5FAF6; border-radius: 10px; padding: 10px 12px; }
  .kpi.accent { border-color: #EE6C4D; background: #FFF6F3; }
  .kpi .lbl { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #5C7265; }
  .kpi .val { font-size: 16px; font-weight: 800; color: #1F3A2B; margin-top: 3px; }
  .kpi .sub { font-size: 9.5px; color: #477A52; margin-top: 2px; font-weight: 600; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
  .box { border: 1px solid #DCE7DD; border-radius: 10px; padding: 10px 12px; }
  h2 { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: #477A52; margin: 0 0 8px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 10px; }
  th { background: #477A52; color: #fff; text-align: left; padding: 6px 8px; font-weight: 700; }
  td { border-bottom: 1px solid #E5ECE6; padding: 5.5px 8px; vertical-align: top; }
  tr:nth-child(even) td { background: #FAFDF9; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .badge { display: inline-block; padding: 1px 6px; border-radius: 99px; font-size: 9px; font-weight: 700; }
  .paid { background: #E5F3E7; color: #2F855A; }
  .pending { background: #FEF5D4; color: #92400E; }
  .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 28px; page-break-inside: avoid; }
  .sig-box { text-align: center; }
  .sig-line { margin-top: 48px; border-top: 1px solid #1F3A2B; padding-top: 4px; font-weight: 700; }
  .toolbar { position: sticky; top: 0; background: #1F3A2B; color: #fff; padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
  .toolbar button { background: #EE6C4D; color: #fff; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 12px; }
  @media print { .toolbar { display: none !important; } }
</style>
</head>
<body>
  <div class="toolbar">
    <span><strong>Preview Laporan PDF (A4)</strong> — Pilih tujuan <em>Save as PDF</em> pada dialog cetak untuk menyimpan file PDF.</span>
    <button onclick="window.print()">Cetak / Simpan PDF</button>
  </div>

  <div class="header">
    <div class="brand">
      <h1>${escapeHtml(report.tenant_name)}</h1>
      <p>Laporan Keuangan &amp; Operasional Eksekutif • ${escapeHtml(report.branch_label)}</p>
    </div>
    <div class="meta">
      <div><strong>Periode:</strong> ${escapeHtml(report.period_label)}</div>
      <div><strong>Dicetak:</strong> ${escapeHtml(printedAt)}</div>
      <div><strong>Oleh:</strong> ${escapeHtml(printedBy)}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi accent">
      <div class="lbl">Omzet Bersih (Net Sales)</div>
      <div class="val">${escapeHtml(formatRp(report.net_sales))}</div>
      <div class="sub">Gross: ${escapeHtml(formatRp(report.gross_sales))}</div>
    </div>
    <div class="kpi">
      <div class="lbl">Estimasi Laba Kotor</div>
      <div class="val">${escapeHtml(formatRp(report.estimated_gross_profit))}</div>
      <div class="sub">Margin Laba: ${report.gross_margin_pct}%</div>
    </div>
    <div class="kpi">
      <div class="lbl">Total Transaksi Valid</div>
      <div class="val">${report.total_orders.toLocaleString("id-ID")} Order</div>
      <div class="sub">Avg Struk: ${escapeHtml(formatRp(report.average_ticket))}</div>
    </div>
    <div class="kpi">
      <div class="lbl">Pajak PBJT &amp; Service</div>
      <div class="val">${escapeHtml(formatRp(report.pbjt_tax_total + report.service_charge_total))}</div>
      <div class="sub">Diskon: ${escapeHtml(formatRp(report.total_discounts))} • MDR: ${escapeHtml(formatRp(report.total_mdr_fee))}</div>
    </div>
  </div>

  <div class="two-col">
    <div class="box">
      <h2>Metode Pembayaran</h2>
      <table>
        <thead><tr><th>Metode</th><th class="num">Qty</th><th class="num">Nominal</th></tr></thead>
        <tbody>
          ${report.payment_methods
            .map(
              (p) =>
                `<tr><td><strong>${escapeHtml(p.method)}</strong></td><td class="num">${p.count}</td><td class="num"><strong>${escapeHtml(formatRp(p.total_amount))}</strong></td></tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
    <div class="box">
      <h2>Tipe Layanan Pesanan</h2>
      <table>
        <thead><tr><th>Tipe Pesanan</th><th class="num">Order</th><th class="num">Nominal</th></tr></thead>
        <tbody>
          ${report.order_types
            .map(
              (t) =>
                `<tr><td><strong>${escapeHtml(t.label)}</strong></td><td class="num">${t.count}</td><td class="num"><strong>${escapeHtml(formatRp(t.total_amount))}</strong></td></tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
  </div>

  <h2>Performa Cabang</h2>
  <table>
    <thead>
      <tr><th>Cabang</th><th>Kota</th><th>Kasir Aktif</th><th class="num">Transaksi</th><th class="num">Omzet Periode</th><th class="num">Stok Kritis</th></tr>
    </thead>
    <tbody>
      ${report.branches
        .map(
          (b) =>
            `<tr><td><strong>${escapeHtml(b.branch_name)}</strong></td><td>${escapeHtml(b.city)}</td><td>${escapeHtml(b.active_cashier)}</td><td class="num">${b.transactions_today}</td><td class="num"><strong>${escapeHtml(formatRp(b.revenue_today))}</strong></td><td class="num">${b.critical_stock_count}</td></tr>`
        )
        .join("")}
    </tbody>
  </table>

  <h2>Top 15 Menu Terlaris &amp; Profitabilitas</h2>
  <table>
    <thead>
      <tr><th>Menu</th><th>Kategori</th><th class="num">Terjual</th><th class="num">Harga</th><th class="num">Omzet</th><th class="num">Laba Kotor</th><th class="num">Margin</th></tr>
    </thead>
    <tbody>
      ${report.menu_sales
        .slice(0, 15)
        .map(
          (m) =>
            `<tr><td><strong>${escapeHtml(m.name)}</strong></td><td>${escapeHtml(m.category)}</td><td class="num">${m.qty_sold}</td><td class="num">${escapeHtml(formatRp(m.unit_price))}</td><td class="num">${escapeHtml(formatRp(m.gross_revenue))}</td><td class="num"><strong>${escapeHtml(formatRp(m.gross_profit))}</strong></td><td class="num">${m.margin_pct}%</td></tr>`
        )
        .join("")}
    </tbody>
  </table>

  <h2>Rincian Transaksi Tercatat (${report.transactions.length} Order)</h2>
  <table>
    <thead>
      <tr><th>No. Order</th><th>Waktu</th><th>Meja / Mode</th><th>Ringkasan Item</th><th class="num">Total</th><th>Status</th></tr>
    </thead>
    <tbody>
      ${report.transactions
        .map(
          (t) =>
            `<tr><td><strong>${escapeHtml(t.order_number)}</strong></td><td>${escapeHtml(new Date(t.created_at).toLocaleString("id-ID", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}</td><td>${escapeHtml(t.table_label)} (${escapeHtml(t.order_type)})</td><td>${escapeHtml(t.items_summary)}</td><td class="num"><strong>${escapeHtml(formatRp(t.grand_total))}</strong></td><td><span class="badge ${t.payment_status === "paid" ? "paid" : "pending"}">${escapeHtml(t.payment_status.toUpperCase())}</span></td></tr>`
        )
        .join("")}
    </tbody>
  </table>

  <div class="sigs">
    <div class="sig-box">
      <div>Disiapkan oleh,</div>
      <div class="sig-line">${escapeHtml(printedBy)}</div>
    </div>
    <div class="sig-box">
      <div>Mengetahui / Owner,</div>
      <div class="sig-line">Pemilik ${escapeHtml(report.tenant_name)}</div>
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
      areaName="Laporan Keuangan & Export PDF/Excel"
    >
      {(session, logout) => (
        <AdminReportsContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function AdminReportsContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState<string>("all");
  const [period, setPeriod] = useState<"today" | "7d" | "30d" | "all">("today");
  const [report, setReport] = useState<FinancialReportResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [menuQuery, setMenuQuery] = useState<string>("");
  const [txStatusFilter, setTxStatusFilter] = useState<"all" | "paid" | "pending">("all");

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ period });
      if (branchId !== "all") params.set("branch_id", branchId);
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
  }, [branchId, period, branches.length]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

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
    a.download = `Laporan-${report.tenant_name.replace(/\s+/g, "-")}-${report.period_code}-${stamp}.xls`;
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
      if (txStatusFilter === "paid") return t.payment_status === "paid";
      if (txStatusFilter === "pending") return t.payment_status !== "paid";
      return true;
    });
  }, [report, txStatusFilter]);

  const totalPayAmount = Math.max(
    1,
    (report?.payment_methods || []).reduce((s, p) => s + p.total_amount, 0)
  );

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Laporan Keuangan & Analitik Eksekutif"
      subtitle="Pantau omzet bersih, laba kotor, pajak PBJT, performa cabang, menu terlaris, dan export langsung ke Excel (4 sheet) atau PDF A4."
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={!report}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F855A] px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#276749] disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel (.xls)
          </button>
          <button
            disabled={!report}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#DC5A3B] disabled:opacity-50"
          >
            <FileText className="h-4 w-4" />
            Export PDF (A4)
          </button>
        </div>
      }
    >
      {/* Filter Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#B8DABF] bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#477A52]">
            <Calendar className="h-4 w-4" />
            Periode:
          </span>
          {[
            { id: "today", label: "Hari Ini" },
            { id: "7d", label: "7 Hari" },
            { id: "30d", label: "30 Hari" },
            { id: "all", label: "Semua" },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id as "today" | "7d" | "30d" | "all")}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                period === p.id
                  ? "bg-[#5D9668] text-white shadow-xs"
                  : "bg-[#FDFCF6] text-[#5C7265] border border-[#DCE7DD] hover:bg-[#E5F3E7]"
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

      {loading || !report ? (
        <div className="rounded-2xl border-2 border-[#B8DABF] bg-white p-12 text-center text-sm font-bold text-[#5C7265]">
          Menyusun laporan keuangan &amp; operasional...
        </div>
      ) : (
        <div className="space-y-6">
          {/* 4 Executive KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border-2 border-[#EE6C4D]/40 bg-gradient-to-br from-[#FFF6F3] to-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#C2410C]">
                  Omzet Bersih ({report.period_label})
                </p>
                <TrendingUp className="h-4 w-4 text-[#EE6C4D]" />
              </div>
              <p className="font-display tabular-nums mt-2 text-2xl font-extrabold text-[#1F3A2B]">
                {formatRp(report.net_sales)}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#5C7265]">
                Penjualan Kotor: {formatRp(report.gross_sales)}
              </p>
            </div>

            <div className="rounded-2xl border-2 border-[#B8DABF] bg-gradient-to-br from-[#E5F3E7]/80 to-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#2F855A]">
                  Estimasi Laba Kotor
                </p>
                <span className="rounded-full bg-[#2F855A] px-2 py-0.5 text-[10px] font-extrabold text-white">
                  Margin {report.gross_margin_pct}%
                </span>
              </div>
              <p className="font-display tabular-nums mt-2 text-2xl font-extrabold text-[#1F3A2B]">
                {formatRp(report.estimated_gross_profit)}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#5C7265]">
                Estimasi HPP: {formatRp(report.estimated_cogs)}
              </p>
            </div>

            <div className="rounded-2xl border-2 border-[#B7D5F0] bg-gradient-to-br from-[#E3F0FB]/80 to-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#1D4ED8]">
                  Volume Transaksi
                </p>
                <Receipt className="h-4 w-4 text-[#1D4ED8]" />
              </div>
              <p className="font-display tabular-nums mt-2 text-2xl font-extrabold text-[#1F3A2B]">
                {report.total_orders.toLocaleString("id-ID")} Order
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#5C7265]">
                Rata-rata Struk: <strong>{formatRp(report.average_ticket)}</strong>
              </p>
            </div>

            <div className="rounded-2xl border-2 border-[#F5DF98] bg-gradient-to-br from-[#FEF5D4]/80 to-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#92400E]">
                  PBJT, Service &amp; Potongan
                </p>
                <CreditCard className="h-4 w-4 text-[#B45309]" />
              </div>
              <p className="font-display tabular-nums mt-2 text-2xl font-extrabold text-[#1F3A2B]">
                {formatRp(report.pbjt_tax_total + report.service_charge_total)}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#5C7265]">
                Diskon: {formatRp(report.total_discounts)} • MDR QRIS:{" "}
                {formatRp(report.total_mdr_fee)}
              </p>
            </div>
          </div>

          {/* Payment Methods & Order Types Breakdown */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border-2 border-[#B8DABF] bg-white p-5 shadow-2xs">
              <h2 className="font-display flex items-center gap-2 text-base font-extrabold">
                <CreditCard className="h-4 w-4 text-[#5D9668]" />
                Komposisi Metode Pembayaran
              </h2>
              <div className="mt-4 space-y-3.5">
                {report.payment_methods.map((pm) => {
                  const pct = Math.round((pm.total_amount / totalPayAmount) * 100);
                  return (
                    <div key={pm.method} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>
                          {pm.method}{" "}
                          <span className="text-[#5C7265]">({pm.count} trx)</span>
                        </span>
                        <span className="tabular-nums font-extrabold text-[#1F3A2B]">
                          {formatRp(pm.total_amount)}{" "}
                          <span className="text-[#5D9668]">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-[#E5F3E7]">
                        <div
                          className={`h-full rounded-full ${
                            pm.method.includes("QRIS")
                              ? "bg-gradient-to-r from-[#EE6C4D] to-[#F59E0B]"
                              : "bg-gradient-to-r from-[#5D9668] to-[#2F855A]"
                          }`}
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl border-2 border-[#F5DF98] bg-white p-5 shadow-2xs">
              <h2 className="font-display flex items-center gap-2 text-base font-extrabold">
                <BarChart3 className="h-4 w-4 text-[#B45309]" />
                Distribusi Tipe Pesanan
              </h2>
              <div className="mt-4 space-y-3">
                {report.order_types.map((ot) => {
                  const pct = Math.round((ot.total_amount / totalPayAmount) * 100);
                  return (
                    <div
                      key={ot.order_type}
                      className="flex items-center justify-between rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-extrabold text-[#1F3A2B]">{ot.label}</p>
                        <p className="text-[11px] text-[#5C7265]">
                          {ot.count.toLocaleString("id-ID")} pesanan • {pct}% porsi omzet
                        </p>
                      </div>
                      <span className="tabular-nums text-sm font-extrabold text-[#477A52]">
                        {formatRp(ot.total_amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Branch Performance Table */}
          <section className="rounded-2xl border-2 border-[#B7D5F0] bg-white p-5 shadow-2xs">
            <h2 className="font-display mb-3 flex items-center gap-2 text-base font-extrabold">
              <Building2 className="h-4 w-4 text-[#1D4ED8]" />
              Performa Cabang ({report.branches.length} Outlet)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b-2 border-[#DCE7DD] bg-[#FDFCF6] text-[11px] uppercase text-[#5C7265]">
                    <th className="px-3 py-2.5">Cabang</th>
                    <th className="px-3 py-2.5">Kasir Aktif</th>
                    <th className="px-3 py-2.5 text-right">Transaksi</th>
                    <th className="px-3 py-2.5 text-right">Omzet Periode</th>
                    <th className="px-3 py-2.5 text-center">Okupansi Meja</th>
                    <th className="px-3 py-2.5 text-center">Stok Kritis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5ECE6]">
                  {report.branches.map((b) => (
                    <tr key={b.branch_id} className="hover:bg-[#F5FAF6]">
                      <td className="px-3 py-2.5 font-extrabold text-[#1F3A2B]">
                        {b.branch_name}{" "}
                        <span className="font-medium text-[#5C7265]">• {b.city}</span>
                      </td>
                      <td className="px-3 py-2.5">{b.active_cashier}</td>
                      <td className="tabular-nums px-3 py-2.5 text-right font-bold">
                        {b.transactions_today.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right font-extrabold text-[#2F855A]">
                        {formatRp(b.revenue_today)}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-center font-bold">
                        {b.occupied_tables} / {b.total_tables}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                            b.critical_stock_count > 0
                              ? "bg-[#FCE4E4] text-[#DC2626]"
                              : "bg-[#E5F3E7] text-[#2F855A]"
                          }`}
                        >
                          {b.critical_stock_count > 0
                            ? `${b.critical_stock_count} Kritis`
                            : "Aman"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Menu Sales & Profitability */}
          <section className="rounded-2xl border-2 border-[#B8DABF] bg-white p-5 shadow-2xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display flex items-center gap-2 text-base font-extrabold">
                <UtensilsCrossed className="h-4 w-4 text-[#5D9668]" />
                Menu Terlaris &amp; Profitabilitas (Top 25)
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
                  <tr className="border-b-2 border-[#DCE7DD] bg-[#FDFCF6] text-[11px] uppercase text-[#5C7265]">
                    <th className="px-3 py-2.5">Menu</th>
                    <th className="px-3 py-2.5">Kategori</th>
                    <th className="px-3 py-2.5 text-right">Terjual</th>
                    <th className="px-3 py-2.5 text-right">Harga</th>
                    <th className="px-3 py-2.5 text-right">Omzet</th>
                    <th className="px-3 py-2.5 text-right">Laba Kotor</th>
                    <th className="px-3 py-2.5 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5ECE6]">
                  {filteredMenus.map((m) => (
                    <tr key={m.menu_id} className="hover:bg-[#F5FAF6]">
                      <td className="px-3 py-2.5 font-extrabold text-[#1F3A2B]">
                        {m.name}
                      </td>
                      <td className="px-3 py-2.5 text-[#5C7265]">{m.category}</td>
                      <td className="tabular-nums px-3 py-2.5 text-right font-bold">
                        {m.qty_sold}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right">
                        {formatRp(m.unit_price)}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right font-bold">
                        {formatRp(m.gross_revenue)}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right font-extrabold text-[#2F855A]">
                        {formatRp(m.gross_profit)}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right">
                        <span className="rounded-full bg-[#E5F3E7] px-2 py-0.5 text-[10px] font-extrabold text-[#2F855A]">
                          {m.margin_pct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Detailed Transaction Ledger */}
          <section className="rounded-2xl border-2 border-[#F3BFC2] bg-white p-5 shadow-2xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display flex items-center gap-2 text-base font-extrabold">
                <Download className="h-4 w-4 text-[#EE6C4D]" />
                Buku Besar Rincian Transaksi ({filteredTx.length})
              </h2>
              <div className="flex items-center gap-1.5 text-xs font-extrabold">
                {[
                  { id: "all", label: "Semua" },
                  { id: "paid", label: "Lunas" },
                  { id: "pending", label: "Open Bill / Belum Bayar" },
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() =>
                      setTxStatusFilter(st.id as "all" | "paid" | "pending")
                    }
                    className={`rounded-lg px-3 py-1 transition ${
                      txStatusFilter === st.id
                        ? "bg-[#EE6C4D] text-white"
                        : "border border-[#DCE7DD] bg-[#FDFCF6] text-[#5C7265]"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b-2 border-[#DCE7DD] bg-[#FDFCF6] text-[11px] uppercase text-[#5C7265]">
                    <th className="px-3 py-2.5">No. Order</th>
                    <th className="px-3 py-2.5">Waktu</th>
                    <th className="px-3 py-2.5">Meja / Mode</th>
                    <th className="px-3 py-2.5">Item</th>
                    <th className="px-3 py-2.5 text-right">Total</th>
                    <th className="px-3 py-2.5">Bayar</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5ECE6]">
                  {filteredTx.map((t) => (
                    <tr key={t.id} className="hover:bg-[#FFF9F8]">
                      <td className="px-3 py-2.5 font-mono font-extrabold text-[#1F3A2B]">
                        {t.order_number}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-2.5 text-[#5C7265]">
                        {new Date(t.created_at).toLocaleString("id-ID", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-3 py-2.5 font-bold">
                        {t.table_label}{" "}
                        <span className="font-normal text-[#5C7265]">
                          ({t.order_type})
                        </span>
                      </td>
                      <td className="max-w-xs truncate px-3 py-2.5 text-[#5C7265]">
                        {t.items_summary}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right font-extrabold text-[#1F3A2B]">
                        {formatRp(t.grand_total)}
                      </td>
                      <td className="px-3 py-2.5">{t.payment_method}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            t.payment_status === "paid"
                              ? "bg-[#E5F3E7] text-[#2F855A]"
                              : "bg-[#FEF5D4] text-[#92400E]"
                          }`}
                        >
                          {t.payment_status === "paid" ? "Lunas" : "Belum Bayar"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Critical Stock Reminder */}
          {report.low_stock_items.length > 0 && (
            <section className="rounded-2xl border-2 border-[#F5DF98] bg-[#FEF5D4]/55 p-5">
              <h2 className="font-display flex items-center gap-2 text-sm font-extrabold text-[#92400E]">
                <AlertTriangle className="h-4 w-4" />
                Peringatan Bahan Baku Menipis / Perlu Belanja ({report.low_stock_items.length})
              </h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {report.low_stock_items.map((s, idx) => (
                  <div
                    key={`${s.ingredient_name}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-[#F5DF98] bg-white px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-extrabold text-[#1F3A2B]">{s.ingredient_name}</p>
                      <p className="text-[10px] text-[#5C7265]">{s.branch_name}</p>
                    </div>
                    <span className="tabular-nums rounded-full bg-[#FCE4E4] px-2.5 py-0.5 font-extrabold text-[#DC2626]">
                      {s.current_stock.toFixed(0)} {s.unit}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
