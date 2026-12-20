import { formatRp } from "@/lib/api";
import { resolveAbsoluteLogoUrl } from "@/lib/brand";

export interface PayslipPrintData {
  tenantName: string;
  tenantLogoUrl?: string;
  branchName?: string;
  branchAddress?: string;
  periodLabel: string;
  periodMonth: string;
  runStatus: string;
  paymentMethod: string;
  approvedBy?: string | null;
  paidAt?: string | null;
  employeeCode: string;
  employeeName: string;
  position: string;
  bankName: string;
  bankAccount: string;
  phone?: string;
  salaryType: string;
  presentDays: number;
  lateCount: number;
  absentDays: number;
  totalWorkHours: number;
  overtimeHours: number;
  basePay: number;
  allowancePay: number;
  overtimePay: number;
  bonusPay: number;
  lateDeduction: number;
  absentDeduction: number;
  cashAdvanceDeduction: number;
  otherDeduction: number;
  grossPay: number;
  totalDeductions: number;
  netPay: number;
  notes?: string;
}

function esc(val: string | number): string {
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Opens an official printable/downloadable PDF Slip Gaji (A5/A4) for CMS (Caffe Management System).
 * Used by BOTH Employees (Download PDF from HP) and Admin/Direktur (Print official signed payslip).
 */
export function openPayslipPrintWindow(
  slip: PayslipPrintData,
  printedByLabel: string
) {
  const win = window.open("", "_blank", "width=820,height=900");
  if (!win) {
    window.alert(
      "Pop-up diblokir browser. Izinkan pop-up untuk membuka & mengunduh PDF Slip Gaji."
    );
    return;
  }

  const statusBadge =
    slip.runStatus === "paid"
      ? "LUNAS / DIBAYARKAN"
      : slip.runStatus === "approved"
      ? "DISETUJUI DIREKTUR"
      : "DRAFT SLIP GAJI";
  const statusColor =
    slip.runStatus === "paid"
      ? "#15803D"
      : slip.runStatus === "approved"
      ? "#1D4ED8"
      : "#B45309";
  const salaryLabel =
    slip.salaryType === "daily"
      ? "Harian"
      : slip.salaryType === "hourly"
      ? "Per Jam (Part-Time)"
      : "Bulanan";

  const printedDate = new Date().toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  const logoAbs = resolveAbsoluteLogoUrl(slip.tenantLogoUrl);

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Slip Gaji — ${esc(slip.employeeName)} (${esc(slip.periodLabel)})</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, -apple-system, sans-serif; color: #1C1917; background: #fff; margin: 0; padding: 0; font-size: 11.5px; line-height: 1.5; }
  .toolbar { position: sticky; top: 0; background: #1F3A2B; color: #fff; padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
  .toolbar button { background: #EE6C4D; color: #fff; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 12px; }
  .sheet { max-width: 720px; margin: 0 auto; border: 2px solid #1F3A2B; border-radius: 14px; padding: 22px 26px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid #1F3A2B; padding-bottom: 12px; margin-bottom: 14px; }
  .brand-wrap { display: flex; align-items: center; gap: 12px; }
  .brand-logo { width: 52px; height: 52px; object-fit: contain; background: #fff; border: 1.5px solid #D6D3D1; border-radius: 12px; padding: 4px; flex-shrink: 0; }
  .cms-pill { display: inline-block; background: #1F3A2B; color: #FEF5D4; font-size: 9px; font-weight: 800; letter-spacing: 0.1em; padding: 2px 9px; border-radius: 99px; margin-bottom: 4px; }
  .top h1 { margin: 0; font-size: 19px; color: #1F3A2B; }
  .top p { margin: 2px 0 0; font-size: 10.5px; color: #57534E; }
  .doc-title { text-align: right; }
  .doc-title h2 { margin: 0; font-size: 16px; letter-spacing: 0.08em; color: #1F3A2B; }
  .status { display: inline-block; margin-top: 5px; border: 1.5px solid ${statusColor}; color: ${statusColor}; font-size: 9.5px; font-weight: 800; padding: 2px 8px; border-radius: 99px; }
  .emp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; background: #FAFAF9; border: 1px solid #E7E5E4; border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; font-size: 11px; }
  .emp-row { display: flex; justify-content: space-between; gap: 8px; }
  .emp-row span:first-child { color: #57534E; }
  .emp-row strong { color: #1C1917; text-align: right; }
  .att-strip { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; }
  .att-box { border: 1px solid #D6D3D1; border-radius: 8px; padding: 7px 10px; text-align: center; }
  .att-box .k { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #57534E; }
  .att-box .v { font-size: 14px; font-weight: 800; color: #1F3A2B; margin-top: 2px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: #1F3A2B; color: #fff; text-align: left; padding: 6px 9px; font-size: 10px; letter-spacing: 0.04em; text-transform: uppercase; }
  th.red { background: #991B1B; }
  td { border-bottom: 1px solid #E7E5E4; padding: 6px 9px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  tr.sub td { background: #F5F5F4; font-weight: 800; border-top: 1.5px solid #A8A29E; }
  .net-box { display: flex; justify-content: space-between; align-items: center; background: #ECFDF5; border: 2px solid #1F3A2B; border-radius: 12px; padding: 14px 18px; margin-top: 8px; }
  .net-box .lbl { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: #1F3A2B; }
  .net-box .sublbl { font-size: 10px; color: #57534E; margin-top: 2px; }
  .net-box .amt { font-size: 22px; font-weight: 900; color: #14532D; font-variant-numeric: tabular-nums; }
  .notes { margin-top: 10px; font-size: 10px; color: #57534E; background: #FEFCE8; border: 1px solid #FDE68A; border-radius: 8px; padding: 8px 12px; }
  .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 26px; page-break-inside: avoid; }
  .sig { text-align: center; font-size: 10.5px; }
  .sig-line { margin-top: 52px; border-top: 1px solid #1C1917; padding-top: 4px; font-weight: 800; }
  .foot { margin-top: 14px; text-align: center; font-size: 9.5px; color: #78716C; border-top: 1px dashed #D6D3D1; padding-top: 8px; }
  @media print { .toolbar { display: none !important; } .sheet { border: 1.5px solid #1F3A2B; } }
</style>
</head>
<body>
  <div class="toolbar">
    <span><strong>Slip Gaji Resmi — CMS (Caffe Management System)</strong> • Klik tombol kanan untuk Cetak / Simpan PDF</span>
    <button onclick="window.print()">Cetak / Download PDF</button>
  </div>

  <div class="sheet">
    <div class="top">
      <div class="brand-wrap">
        ${logoAbs ? `<img src="${esc(logoAbs)}" alt="${esc(slip.tenantName)}" class="brand-logo" />` : ""}
        <div>
          <span class="cms-pill">CMS • CAFFE MANAGEMENT SYSTEM</span>
          <h1>${esc(slip.tenantName)}</h1>
          <p>${esc(slip.branchName || slip.tenantName)}${slip.branchAddress ? ` • ${esc(slip.branchAddress)}` : ""}</p>
        </div>
      </div>
      <div class="doc-title">
        <h2>SLIP GAJI KARYAWAN</h2>
        <p>Periode: <strong>${esc(slip.periodLabel)}</strong></p>
        <span class="status">${statusBadge}</span>
      </div>
    </div>

    <div class="emp-grid">
      <div class="emp-row"><span>Nama Karyawan</span><strong>${esc(slip.employeeName)}</strong></div>
      <div class="emp-row"><span>ID Karyawan</span><strong>${esc(slip.employeeCode)}</strong></div>
      <div class="emp-row"><span>Jabatan</span><strong>${esc(slip.position)}</strong></div>
      <div class="emp-row"><span>Skema Gaji</span><strong>${salaryLabel}</strong></div>
      <div class="emp-row"><span>Metode Pembayaran</span><strong>${esc(slip.paymentMethod)}</strong></div>
      <div class="emp-row"><span>Rekening Tujuan</span><strong>${esc(slip.bankName)} • ${esc(slip.bankAccount || "-")}</strong></div>
    </div>

    <div class="att-strip">
      <div class="att-box"><div class="k">Hari Hadir</div><div class="v">${slip.presentDays} Hari</div></div>
      <div class="att-box"><div class="k">Total Jam Kerja</div><div class="v">${slip.totalWorkHours} Jam</div></div>
      <div class="att-box"><div class="k">Jam Lembur</div><div class="v">${slip.overtimeHours} Jam</div></div>
      <div class="att-box"><div class="k">Telat / Alpha</div><div class="v">${slip.lateCount} / ${slip.absentDays}</div></div>
    </div>

    <div class="cols">
      <table>
        <thead><tr><th>Penerimaan (Earnings)</th><th class="num">Nominal</th></tr></thead>
        <tbody>
          <tr><td>Gaji Pokok</td><td class="num">${esc(formatRp(slip.basePay))}</td></tr>
          <tr><td>Tunjangan Makan &amp; Transport</td><td class="num">${esc(formatRp(slip.allowancePay))}</td></tr>
          <tr><td>Upah Lembur (${slip.overtimeHours} jam)</td><td class="num">${esc(formatRp(slip.overtimePay))}</td></tr>
          <tr><td>Bonus / Insentif / Service</td><td class="num">${esc(formatRp(slip.bonusPay))}</td></tr>
          <tr class="sub"><td>Total Penerimaan (Bruto)</td><td class="num">${esc(formatRp(slip.grossPay))}</td></tr>
        </tbody>
      </table>

      <table>
        <thead><tr><th class="red">Potongan (Deductions)</th><th class="num red">Nominal</th></tr></thead>
        <tbody>
          <tr><td>Potongan Keterlambatan (${slip.lateCount}×)</td><td class="num">${esc(formatRp(slip.lateDeduction))}</td></tr>
          <tr><td>Potongan Alpha (${slip.absentDays} hari)</td><td class="num">${esc(formatRp(slip.absentDeduction))}</td></tr>
          <tr><td>Kasbon / Pinjaman Karyawan</td><td class="num">${esc(formatRp(slip.cashAdvanceDeduction))}</td></tr>
          <tr><td>Potongan Lainnya</td><td class="num">${esc(formatRp(slip.otherDeduction))}</td></tr>
          <tr class="sub"><td>Total Potongan</td><td class="num">${esc(formatRp(slip.totalDeductions))}</td></tr>
        </tbody>
      </table>
    </div>

    <div class="net-box">
      <div>
        <div class="lbl">GAJI BERSIH DITERIMA (TAKE-HOME PAY)</div>
        <div class="sublbl">Ditransfer ke ${esc(slip.bankName)} ${esc(slip.bankAccount || "-")} • Tanggal cetak: ${esc(printedDate)}</div>
      </div>
      <div class="amt">${esc(formatRp(slip.netPay))}</div>
    </div>

    ${slip.notes ? `<div class="notes"><strong>Catatan HR / Payroll:</strong> ${esc(slip.notes)}</div>` : ""}

    <div class="sigs">
      <div class="sig">
        <div>Diterima oleh (Karyawan),</div>
        <div class="sig-line">${esc(slip.employeeName)}</div>
        <div>${esc(slip.position)} • ${esc(slip.employeeCode)}</div>
      </div>
      <div class="sig">
        <div>Disetujui oleh (Direktur / Owner),</div>
        <div class="sig-line">${esc(slip.approvedBy || `Direktur ${slip.tenantName}`)}</div>
        <div>Dicetak via CMS oleh: ${esc(printedByLabel)}</div>
      </div>
    </div>

    <div class="foot">
      Dokumen ini diterbitkan secara sah oleh CMS (Caffe Management System) — ${esc(slip.tenantName)}. Rahasia &amp; hanya untuk penerima yang bersangkutan.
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

export function buildPayslipWhatsAppUrl(slip: PayslipPrintData): string {
  const cleanPhone = (slip.phone || "").replace(/[^0-9]/g, "");
  const intlPhone = cleanPhone.startsWith("0")
    ? `62${cleanPhone.slice(1)}`
    : cleanPhone;

  const text = [
    `💼 *SLIP GAJI RESMI — ${slip.tenantName}*`,
    `CMS (Caffe Management System)`,
    `Periode: *${slip.periodLabel}*`,
    `Nama: ${slip.employeeName} (${slip.employeeCode}) • ${slip.position}`,
    ``,
    `📊 *Kehadiran:* ${slip.presentDays} hari hadir | Lembur ${slip.overtimeHours} jam | Telat ${slip.lateCount}×`,
    `💰 *Total Penerimaan:* ${formatRp(slip.grossPay)}`,
    `➖ *Total Potongan:* ${formatRp(slip.totalDeductions)}`,
    `✅ *GAJI BERSIH (Take-Home Pay): ${formatRp(slip.netPay)}*`,
    `🏦 Rekening: ${slip.bankName} ${slip.bankAccount || "-"}`,
    ``,
    `Anda juga dapat mengunduh Slip Gaji PDF resmi kapan saja melalui Portal Karyawan (/attendance) dengan PIN Anda.`,
  ].join("\n");

  return intlPhone
    ? `https://wa.me/${intlPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}
