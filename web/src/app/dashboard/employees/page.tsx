"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Crosshair,
  Edit3,
  FileSpreadsheet,
  Fingerprint,
  IdCard,
  MapPin,
  MessageCircle,
  Plus,
  Printer,
  Save,
  ScanFace,
  Settings,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { authFetch, formatRp } from "@/lib/api";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";
import {
  buildPayslipWhatsAppUrl,
  openPayslipPrintWindow,
  type PayslipPrintData,
} from "@/components/PayslipPrintHelper";

interface Employee {
  id: string;
  branch_id: string;
  employee_code: string;
  full_name: string;
  position: string;
  employment_status: string;
  phone: string;
  bank_name: string;
  bank_account: string;
  join_date: string;
  salary_type: "monthly" | "daily" | "hourly";
  base_salary: number;
  daily_allowance: number;
  overtime_rate_per_hour: number;
  late_penalty: number;
  shift_start: string;
  shift_end: string;
  is_active: boolean;
}

interface AttendanceSettings {
  tenant_id: string;
  cafe_latitude: number;
  cafe_longitude: number;
  location_label: string;
  max_radius_meters: number;
  require_gps: boolean;
  strict_radius_block: boolean;
  require_face_detection: boolean;
  late_tolerance_minutes: number;
  allow_self_service_portal: boolean;
}

interface AttendanceRecord {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  position: string;
  work_date: string;
  status: "present" | "late" | "permission" | "sick" | "leave" | "absent";
  clock_in_at?: string | null;
  clock_out_at?: string | null;
  late_minutes: number;
  work_minutes: number;
  overtime_minutes: number;
  clock_in_distance_m?: number | null;
  clock_in_photo_url?: string | null;
  clock_out_distance_m?: number | null;
  clock_out_photo_url?: string | null;
  face_verified: boolean;
  face_confidence: number;
  out_of_radius: boolean;
  notes?: string | null;
  verified_by?: string | null;
}

interface PayrollRun {
  id: string;
  period_month: string;
  period_label: string;
  status: "draft" | "approved" | "paid";
  total_employees: number;
  total_gross_pay: number;
  total_deductions: number;
  total_net_pay: number;
  payment_method: string;
  approved_by?: string | null;
  paid_at?: string | null;
  created_by: string;
}

interface PayrollItem {
  id: string;
  payroll_run_id: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  position: string;
  bank_name: string;
  bank_account: string;
  phone: string;
  salary_type: "monthly" | "daily" | "hourly";
  period_month: string;
  present_days: number;
  late_count: number;
  absent_days: number;
  total_work_hours: number;
  overtime_hours: number;
  base_pay: number;
  allowance_pay: number;
  overtime_pay: number;
  bonus_pay: number;
  late_deduction: number;
  absent_deduction: number;
  cash_advance_deduction: number;
  other_deduction: number;
  gross_pay: number;
  total_deductions: number;
  net_pay: number;
  notes: string;
}

export default function AdminEmployeesPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="CMS — Manajemen Karyawan, Absensi & Gaji"
    >
      {(session, logout) => (
        <AdminEmployeesContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

type HrTab = "employees" | "attendance" | "payroll" | "settings";

function AdminEmployeesContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const isOwner =
    session.user.role === "owner" || session.user.role === "super_admin";

  const currentYm = useMemo(() => new Date().toISOString().slice(0, 7), []);
  const [activeTab, setActiveTab] = useState<HrTab>("employees");
  const [selectedMonth, setSelectedMonth] = useState<string>(currentYm);

  const [tenantName, setTenantName] = useState("Pendopo Coffee");
  const [tenantLogoUrl, setTenantLogoUrl] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [payrollItems, setPayrollItems] = useState<PayrollItem[]>([]);
  const [attSettings, setAttSettings] = useState<AttendanceSettings | null>(null);

  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  // Employee Modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [eName, setEName] = useState("");
  const [ePos, setEPos] = useState("Barista");
  const [eStatus, setEStatus] = useState("Tetap");
  const [ePhone, setEPhone] = useState("");
  const [eBank, setEBank] = useState("BCA");
  const [eRek, setERek] = useState("");
  const [eSalType, setESalType] = useState<"monthly" | "daily" | "hourly">("monthly");
  const [eBase, setEBase] = useState("3000000");
  const [eAllow, setEAllow] = useState("25000");
  const [eOt, setEOt] = useState("22000");
  const [eLate, setELate] = useState("15000");
  const [eStart, setEStart] = useState("09:00");
  const [eEnd, setEEnd] = useState("18:00");
  const [ePin, setEPin] = useState("1234");
  const [savingEmp, setSavingEmp] = useState(false);

  // Manual Attendance Modal
  const [manualOpen, setManualOpen] = useState(false);
  const [mEmpId, setMEmpId] = useState("");
  const [mDate, setMDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mStatus, setMStatus] = useState<AttendanceRecord["status"]>("permission");
  const [mWorkMins, setMWorkMins] = useState("480");
  const [mOtMins, setMOtMins] = useState("0");
  const [mNotes, setMNotes] = useState("");

  // Edit Payroll Item Modal
  const [editPayItem, setEditPayItem] = useState<PayrollItem | null>(null);
  const [pBonus, setPBonus] = useState("0");
  const [pKasbon, setPKasbon] = useState("0");
  const [pOther, setPOther] = useState("0");
  const [pNotes, setPNotes] = useState("");

  // GPS & Face Settings states
  const [savingSettings, setSavingSettings] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [generatingPayroll, setGeneratingPayroll] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const loadAll = useCallback(async () => {
    try {
      const [empRes, attRes, payRes, setRes] = await Promise.all([
        authFetch<Employee[]>("/admin/employees"),
        authFetch<AttendanceRecord[]>(`/admin/attendance?month=${selectedMonth}`),
        authFetch<{
          tenant_name: string;
          tenant_logo_url?: string;
          runs: PayrollRun[];
          items: PayrollItem[];
        }>(`/admin/payroll?month=${selectedMonth}`),
        authFetch<AttendanceSettings>("/admin/attendance/settings"),
      ]);
      setEmployees(empRes);
      setAttendance(attRes);
      setTenantName(payRes.tenant_name || "Pendopo Coffee");
      setTenantLogoUrl(payRes.tenant_logo_url || "");
      setRuns(payRes.runs);
      setPayrollItems(payRes.items);
      setAttSettings(setRes);
      if (empRes.length > 0 && !mEmpId) setMEmpId(empRes[0].id);
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat data HR & Payroll",
      });
    }
  }, [selectedMonth, mEmpId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function openCreateEmployee() {
    setEditingEmp(null);
    setEName("");
    setEPos("Barista");
    setEStatus("Tetap");
    setEPhone("");
    setEBank("BCA");
    setERek("");
    setESalType("monthly");
    setEBase("3000000");
    setEAllow("25000");
    setEOt("22000");
    setELate("15000");
    setEStart("09:00");
    setEEnd("18:00");
    setEPin("1234");
    setEmpModalOpen(true);
  }

  function openEditEmployee(emp: Employee) {
    setEditingEmp(emp);
    setEName(emp.full_name);
    setEPos(emp.position);
    setEStatus(emp.employment_status);
    setEPhone(emp.phone);
    setEBank(emp.bank_name);
    setERek(emp.bank_account);
    setESalType(emp.salary_type);
    setEBase(String(emp.base_salary));
    setEAllow(String(emp.daily_allowance));
    setEOt(String(emp.overtime_rate_per_hour));
    setELate(String(emp.late_penalty));
    setEStart(emp.shift_start);
    setEEnd(emp.shift_end);
    setEPin("");
    setEmpModalOpen(true);
  }

  async function handleSaveEmployee(e: React.FormEvent) {
    e.preventDefault();
    setSavingEmp(true);
    try {
      if (editingEmp) {
        await authFetch(`/admin/employees/${editingEmp.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            full_name: eName,
            position: ePos,
            employment_status: eStatus,
            phone: ePhone,
            bank_name: eBank,
            bank_account: eRek,
            salary_type: eSalType,
            base_salary: Number(eBase) || 0,
            daily_allowance: Number(eAllow) || 0,
            overtime_rate_per_hour: Number(eOt) || 0,
            late_penalty: Number(eLate) || 0,
            shift_start: eStart,
            shift_end: eEnd,
            new_pin: ePin.trim().length >= 4 ? ePin.trim() : null,
          }),
        });
        setNotice({ type: "ok", text: `Data karyawan "${eName}" berhasil diperbarui!` });
      } else {
        await authFetch("/admin/employees", {
          method: "POST",
          body: JSON.stringify({
            full_name: eName,
            position: ePos,
            employment_status: eStatus,
            phone: ePhone,
            bank_name: eBank,
            bank_account: eRek,
            salary_type: eSalType,
            base_salary: Number(eBase) || 0,
            daily_allowance: Number(eAllow) || 0,
            overtime_rate_per_hour: Number(eOt) || 0,
            late_penalty: Number(eLate) || 0,
            shift_start: eStart,
            shift_end: eEnd,
            pin: ePin.trim() || "1234",
          }),
        });
        setNotice({
          type: "ok",
          text: `Karyawan baru "${eName}" berhasil ditambahkan! Siap absen di /attendance.`,
        });
      }
      setEmpModalOpen(false);
      await loadAll();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menyimpan data karyawan",
      });
    } finally {
      setSavingEmp(false);
    }
  }

  async function handleDeleteEmployee(emp: Employee) {
    if (!window.confirm(`Hapus karyawan "${emp.full_name}" (${emp.employee_code})?`)) return;
    try {
      await authFetch(`/admin/employees/${emp.id}`, { method: "DELETE" });
      setNotice({ type: "ok", text: `Karyawan "${emp.full_name}" dihapus.` });
      await loadAll();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Hanya Owner yang dapat menghapus karyawan",
      });
    }
  }

  async function handleManualAttendance(e: React.FormEvent) {
    e.preventDefault();
    try {
      await authFetch("/admin/attendance/manual", {
        method: "POST",
        body: JSON.stringify({
          employee_id: mEmpId,
          work_date: mDate,
          status: mStatus,
          work_minutes: Number(mWorkMins) || 0,
          overtime_minutes: Number(mOtMins) || 0,
          notes: mNotes.trim() || null,
        }),
      });
      setManualOpen(false);
      setMNotes("");
      setNotice({ type: "ok", text: "Catatan absensi manual berhasil disimpan!" });
      await loadAll();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menyimpan absen manual",
      });
    }
  }

  async function handleGeneratePayroll() {
    setGeneratingPayroll(true);
    try {
      await authFetch("/admin/payroll/generate", {
        method: "POST",
        body: JSON.stringify({ period_month: selectedMonth }),
      });
      setNotice({
        type: "ok",
        text: `Payroll periode ${selectedMonth} dihitung otomatis dari rekap absensi seluruh karyawan!`,
      });
      await loadAll();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menghitung payroll",
      });
    } finally {
      setGeneratingPayroll(false);
    }
  }

  async function handleUpdatePayrollItem(e: React.FormEvent) {
    e.preventDefault();
    if (!editPayItem) return;
    try {
      await authFetch(`/admin/payroll/items/${editPayItem.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          bonus_pay: Number(pBonus) || 0,
          cash_advance_deduction: Number(pKasbon) || 0,
          other_deduction: Number(pOther) || 0,
          notes: pNotes,
        }),
      });
      setEditPayItem(null);
      setNotice({ type: "ok", text: "Rincian slip gaji berhasil diperbarui!" });
      await loadAll();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal memperbarui slip gaji",
      });
    }
  }

  async function handleChangePayrollStatus(
    run: PayrollRun,
    nextStatus: "approved" | "paid"
  ) {
    try {
      await authFetch(`/admin/payroll/${run.id}/status`, {
        method: "POST",
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice({
        type: "ok",
        text:
          nextStatus === "paid"
            ? `Payroll ${run.period_label} ditandai LUNAS (Paid) & masuk ke Beban Gaji Laporan Laba Rugi (P&L)!`
            : `Payroll ${run.period_label} disetujui Direktur & masuk ke Beban Gaji Laporan Laba Rugi (P&L)!`,
      });
      await loadAll();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Hanya Owner/Direktur yang dapat menyetujui payroll",
      });
    }
  }

  function toPayslipData(item: PayrollItem, run?: PayrollRun): PayslipPrintData {
    return {
      tenantName,
      tenantLogoUrl,
      periodLabel: run?.period_label || `Periode ${item.period_month}`,
      periodMonth: item.period_month,
      runStatus: run?.status || "draft",
      paymentMethod: run?.payment_method || "Transfer Bank",
      approvedBy: run?.approved_by,
      paidAt: run?.paid_at,
      employeeCode: item.employee_code,
      employeeName: item.employee_name,
      position: item.position,
      bankName: item.bank_name,
      bankAccount: item.bank_account,
      phone: item.phone,
      salaryType: item.salary_type,
      presentDays: item.present_days,
      lateCount: item.late_count,
      absentDays: item.absent_days,
      totalWorkHours: item.total_work_hours,
      overtimeHours: item.overtime_hours,
      basePay: item.base_pay,
      allowancePay: item.allowance_pay,
      overtimePay: item.overtime_pay,
      bonusPay: item.bonus_pay,
      lateDeduction: item.late_deduction,
      absentDeduction: item.absent_deduction,
      cashAdvanceDeduction: item.cash_advance_deduction,
      otherDeduction: item.other_deduction,
      grossPay: item.gross_pay,
      totalDeductions: item.total_deductions,
      netPay: item.net_pay,
      notes: item.notes,
    };
  }

  function handleExportPayrollExcel() {
    if (payrollItems.length === 0) return;
    const esc = (v: string | number) =>
      String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const rows = [
      `<Row><Cell><Data ss:Type="String">CMS (CAFFE MANAGEMENT SYSTEM) — REKAP PAYROLL ${esc(selectedMonth)}</Data></Cell></Row>`,
      `<Row><Cell><Data ss:Type="String">ID</Data></Cell><Cell><Data ss:Type="String">Nama</Data></Cell><Cell><Data ss:Type="String">Jabatan</Data></Cell><Cell><Data ss:Type="String">Bank</Data></Cell><Cell><Data ss:Type="String">No Rekening</Data></Cell><Cell><Data ss:Type="String">Hadir</Data></Cell><Cell><Data ss:Type="String">Lembur (Jam)</Data></Cell><Cell><Data ss:Type="String">Bruto (Rp)</Data></Cell><Cell><Data ss:Type="String">Potongan (Rp)</Data></Cell><Cell><Data ss:Type="String">Gaji Bersih (Rp)</Data></Cell></Row>`,
      ...payrollItems.map(
        (i) =>
          `<Row><Cell><Data ss:Type="String">${esc(i.employee_code)}</Data></Cell><Cell><Data ss:Type="String">${esc(i.employee_name)}</Data></Cell><Cell><Data ss:Type="String">${esc(i.position)}</Data></Cell><Cell><Data ss:Type="String">${esc(i.bank_name)}</Data></Cell><Cell><Data ss:Type="String">${esc(i.bank_account)}</Data></Cell><Cell><Data ss:Type="Number">${i.present_days}</Data></Cell><Cell><Data ss:Type="Number">${i.overtime_hours}</Data></Cell><Cell><Data ss:Type="Number">${i.gross_pay}</Data></Cell><Cell><Data ss:Type="Number">${i.total_deductions}</Data></Cell><Cell><Data ss:Type="Number">${i.net_pay}</Data></Cell></Row>`
      ),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Payroll ${esc(selectedMonth)}"><Table>${rows.join("")}</Table></Worksheet></Workbook>`;
    const blob = new Blob(["\ufeff", xml], {
      type: "application/vnd.ms-excel;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `CMS-Payroll-${selectedMonth}.xls`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleDetectCurrentGps() {
    if (!navigator.geolocation || !attSettings) {
      setNotice({ type: "err", text: "Browser tidak mendukung GPS Geolocation." });
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setAttSettings({
          ...attSettings,
          cafe_latitude: Number(pos.coords.latitude.toFixed(6)),
          cafe_longitude: Number(pos.coords.longitude.toFixed(6)),
        });
        setLocatingGps(false);
        setNotice({
          type: "ok",
          text: `Koordinat GPS lokasi Anda terdeteksi (${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}). Klik Simpan Pengaturan!`,
        });
      },
      (err) => {
        setLocatingGps(false);
        setNotice({
          type: "err",
          text: `Gagal membaca GPS (${err.message}). Anda tetap bisa mengisi koordinat Latitude/Longitude dari Google Maps secara manual.`,
        });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSaveAttendanceSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!attSettings) return;
    setSavingSettings(true);
    try {
      const updated = await authFetch<AttendanceSettings>("/admin/attendance/settings", {
        method: "PATCH",
        body: JSON.stringify(attSettings),
      });
      setAttSettings(updated);
      setNotice({
        type: "ok",
        text: `Pengaturan Absen GPS (radius ${updated.max_radius_meters}m) & Face Detection berhasil disimpan!`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menyimpan pengaturan absensi",
      });
    } finally {
      setSavingSettings(false);
    }
  }

  const currentRun = runs[0] || null;

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Manajemen Karyawan, Absensi GPS/Wajah & Penggajian"
      subtitle="Terpadu dalam CMS (Caffe Management System) — absensi mandiri karyawan via HP, slip gaji PDF, dan integrasi otomatis ke Laporan Laba Rugi (P&L)."
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/attendance"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]"
          >
            <Fingerprint className="h-3.5 w-3.5 text-[#477A52]" />
            Buka Portal Absen Karyawan
          </Link>
          <button
            type="button"
            onClick={openCreateEmployee}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#DC5A3B]"
          >
            <UserPlus className="h-4 w-4" />
            Tambah Karyawan
          </button>
        </div>
      }
    >
      {/* Floating Toast */}
      {notice && (
        <div
          role="status"
          className={`fixed bottom-4 left-4 right-4 z-50 flex items-start gap-3 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg sm:bottom-5 sm:left-auto sm:right-5 sm:max-w-md ${
            notice.type === "ok"
              ? "border-[#5D9668] bg-[#1F3A2B] text-white"
              : "border-[#DC2626] bg-[#991B1B] text-white"
          }`}
        >
          {notice.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#86EFAC]" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#FEF5D4]" />
          )}
          <p className="flex-1 leading-snug text-white">{notice.text}</p>
          <button type="button" onClick={() => setNotice(null)} className="p-0.5 text-white/80">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#DCE7DD] bg-white p-4">
          <p className="text-[10px] font-extrabold uppercase text-[#5C7265]">Total Karyawan Aktif</p>
          <p className="font-display tabular-nums mt-1 text-2xl font-extrabold">
            {employees.filter((e) => e.is_active).length} Orang
          </p>
          <p className="text-[11px] text-[#5D9668]">Siap absen via /attendance</p>
        </div>
        <div className="rounded-2xl border border-[#DCE7DD] bg-white p-4">
          <p className="text-[10px] font-extrabold uppercase text-[#5C7265]">
            Log Absensi ({selectedMonth})
          </p>
          <p className="font-display tabular-nums mt-1 text-2xl font-extrabold text-[#1D4ED8]">
            {attendance.length} Catatan
          </p>
          <p className="text-[11px] text-[#5C7265]">
            {attendance.filter((a) => a.face_verified).length} terverifikasi FaceAI
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE7DD] bg-white p-4">
          <p className="text-[10px] font-extrabold uppercase text-[#5C7265]">
            Total Payroll ({selectedMonth})
          </p>
          <p className="font-display tabular-nums mt-1 text-2xl font-extrabold text-[#1F3A2B]">
            {formatRp(currentRun?.total_net_pay || 0)}
          </p>
          <p className="text-[11px] text-[#92400E]">
            Status: {(currentRun?.status || "BELUM DIHITUNG").toUpperCase()}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE7DD] bg-white p-4">
          <p className="text-[10px] font-extrabold uppercase text-[#5C7265]">
            Keamanan Absen HP
          </p>
          <p className="font-display mt-1 text-base font-extrabold text-[#1F3A2B]">
            {attSettings?.require_gps ? `GPS ${attSettings.max_radius_meters}m` : "GPS Bebas"} •{" "}
            {attSettings?.require_face_detection ? "FaceAI ON" : "FaceAI OFF"}
          </p>
          <p className="text-[11px] text-[#5C7265]">
            Toleransi telat: {attSettings?.late_tolerance_minutes ?? 10} menit
          </p>
        </div>
      </div>

      {/* Navigation Tabs + Month Picker */}
      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-[#DCE7DD] bg-white p-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 overflow-x-auto">
          {[
            { id: "employees", label: "Daftar Karyawan", icon: Users },
            { id: "attendance", label: "Absensi GPS & Wajah", icon: ScanFace },
            { id: "payroll", label: "Payroll & Slip Gaji", icon: Banknote },
            { id: "settings", label: "Pengaturan GPS & Face", icon: Settings },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id as HrTab)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                activeTab === id
                  ? "bg-[#5D9668] text-white"
                  : "text-[#5C7265] hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 px-2 text-xs font-extrabold text-[#477A52]">
          <Calendar className="h-4 w-4" />
          <span>Bulan:</span>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-xl border border-[#B8DABF] bg-[#FDFCF6] px-2.5 py-1 text-xs font-extrabold text-[#1F3A2B]"
          />
        </label>
      </div>

      {/* TAB 1: DAFTAR KARYAWAN */}
      {activeTab === "employees" && (
        <div className="grid gap-4 md:grid-cols-2">
          {employees.map((emp) => (
            <div
              key={emp.id}
              className="rounded-2xl border border-[#DCE7DD] bg-white p-4 text-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#5D9668] font-display text-sm font-extrabold text-white">
                    {emp.full_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-sm font-extrabold">{emp.full_name}</h3>
                      <span className="rounded-full bg-[#E5F3E7] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#477A52]">
                        {emp.employee_code}
                      </span>
                      <span className="rounded-full bg-[#FEF5D4] px-2 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                        {emp.employment_status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-semibold text-[#5C7265]">
                      {emp.position} • Shift {emp.shift_start}–{emp.shift_end} WIB
                    </p>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditEmployee(emp)}
                    className="rounded-xl border border-[#B8DABF] bg-[#E5F3E7] p-2 text-[#1F3A2B] hover:bg-[#5D9668] hover:text-white"
                    title="Edit Karyawan"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => handleDeleteEmployee(emp)}
                      className="rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] p-2 text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                      title="Hapus Karyawan"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3 text-[11px]">
                <div>
                  <span className="text-[#5C7265]">Gaji Pokok ({emp.salary_type}):</span>
                  <p className="tabular-nums font-extrabold text-[#1F3A2B]">
                    {formatRp(emp.base_salary)}
                  </p>
                </div>
                <div>
                  <span className="text-[#5C7265]">Tunjangan Hadir / Lembur:</span>
                  <p className="tabular-nums font-extrabold text-[#1F3A2B]">
                    {formatRp(emp.daily_allowance)}/hr • {formatRp(emp.overtime_rate_per_hour)}/jam
                  </p>
                </div>
                <div>
                  <span className="text-[#5C7265]">Rekening Gaji:</span>
                  <p className="font-bold">
                    {emp.bank_name} • {emp.bank_account || "-"}
                  </p>
                </div>
                <div>
                  <span className="text-[#5C7265]">WhatsApp / Bergabung:</span>
                  <p className="font-bold">
                    {emp.phone || "-"} • {emp.join_date}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: ABSENSI GPS & WAJAH */}
      {activeTab === "attendance" && (
        <section className="rounded-2xl border border-[#DCE7DD] bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-extrabold">
                Rekap Absensi Karyawan ({selectedMonth})
              </h2>
              <p className="text-xs text-[#5C7265]">
                Menampilkan jam masuk/pulang, verifikasi jarak GPS, deteksi wajah &amp; foto selfie
              </p>
            </div>
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#5D9668] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#477A52]"
            >
              <Plus className="h-3.5 w-3.5" />
              Catat Izin / Sakit / Koreksi
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b-2 border-[#DCE7DD] bg-[#FDFCF6] text-[10px] uppercase text-[#5C7265]">
                  <th className="px-3 py-2.5">Tanggal</th>
                  <th className="px-3 py-2.5">Karyawan</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Masuk / Pulang</th>
                  <th className="px-3 py-2.5">Verifikasi GPS &amp; Wajah</th>
                  <th className="px-3 py-2.5 text-right">Kerja / Lembur</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE7DD]">
                {attendance.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-[#5C7265]">
                      Belum ada catatan absensi pada bulan {selectedMonth}.
                    </td>
                  </tr>
                ) : (
                  attendance.map((a) => (
                    <tr key={a.id} className="hover:bg-[#FDFCF6]">
                      <td className="px-3 py-2.5 font-mono font-bold">{a.work_date}</td>
                      <td className="px-3 py-2.5">
                        <p className="font-extrabold">{a.employee_name}</p>
                        <p className="text-[10px] text-[#5C7265]">
                          {a.employee_code} • {a.position}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            a.status === "present"
                              ? "bg-[#E5F3E7] text-[#2F855A]"
                              : a.status === "late"
                              ? "bg-[#FEF5D4] text-[#92400E]"
                              : a.status === "absent"
                              ? "bg-[#FCE4E4] text-[#DC2626]"
                              : "bg-[#E3F0FB] text-[#1D4ED8]"
                          }`}
                        >
                          {a.status === "present"
                            ? "Hadir"
                            : a.status === "late"
                            ? `Telat ${a.late_minutes}m`
                            : a.status === "permission"
                            ? "Izin"
                            : a.status === "sick"
                            ? "Sakit"
                            : a.status === "leave"
                            ? "Cuti"
                            : "Alpha"}
                        </span>
                      </td>
                      <td className="tabular-nums px-3 py-2.5">
                        <div>
                          In:{" "}
                          <strong>
                            {a.clock_in_at
                              ? new Date(a.clock_in_at).toLocaleTimeString("id-ID", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "-"}
                          </strong>
                        </div>
                        <div className="text-[11px] text-[#5C7265]">
                          Out:{" "}
                          {a.clock_out_at
                            ? new Date(a.clock_out_at).toLocaleTimeString("id-ID", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "Belum pulang"}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {typeof a.clock_in_distance_m === "number" && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                a.out_of_radius
                                  ? "bg-[#FCE4E4] text-[#DC2626]"
                                  : "bg-[#E5F3E7] text-[#2F855A]"
                              }`}
                            >
                              <MapPin className="h-3 w-3" />
                              {a.clock_in_distance_m} m
                            </span>
                          )}
                          {a.face_verified && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F0FB] px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                              <ScanFace className="h-3 w-3" />
                              Face {a.face_confidence}%
                            </span>
                          )}
                          {a.clock_in_photo_url && (
                            <button
                              type="button"
                              onClick={() => setPhotoPreviewUrl(a.clock_in_photo_url!)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#B8DABF] bg-white px-2 py-0.5 text-[10px] font-bold text-[#1F3A2B] hover:bg-[#E5F3E7]"
                            >
                              <Camera className="h-3 w-3" />
                              Foto
                            </button>
                          )}
                        </div>
                        {a.notes && (
                          <p className="mt-0.5 text-[10px] text-[#5C7265]">{a.notes}</p>
                        )}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right">
                        <p className="font-bold">
                          {(a.work_minutes / 60).toFixed(1)} jam
                        </p>
                        {a.overtime_minutes > 0 && (
                          <p className="text-[10px] font-extrabold text-[#EE6C4D]">
                            +{(a.overtime_minutes / 60).toFixed(1)} jam lembur
                          </p>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: PAYROLL & SLIP GAJI */}
      {activeTab === "payroll" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-4">
            <div>
              <p className="text-[10px] font-extrabold uppercase text-[#92400E]">
                Periode Penggajian: {selectedMonth}
              </p>
              <h2 className="font-display text-lg font-extrabold text-[#1F3A2B]">
                {currentRun
                  ? `${currentRun.period_label} — Total ${formatRp(currentRun.total_net_pay)} (${currentRun.status.toUpperCase()})`
                  : `Belum ada payroll untuk ${selectedMonth}`}
              </h2>
              <p className="text-xs text-[#5C7265]">
                Klik Hitung Gaji Otomatis untuk menarik hari hadir, lembur &amp; potongan telat dari absensi bulan ini.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={generatingPayroll || currentRun?.status === "paid"}
                onClick={handleGeneratePayroll}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5D9668] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#477A52] disabled:opacity-50"
              >
                <Banknote className="h-4 w-4" />
                {generatingPayroll ? "Menghitung..." : "Hitung Gaji Otomatis"}
              </button>
              {currentRun && isOwner && currentRun.status === "draft" && (
                <button
                  type="button"
                  onClick={() => handleChangePayrollStatus(currentRun, "approved")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Setujui (Direktur)
                </button>
              )}
              {currentRun && isOwner && currentRun.status !== "paid" && (
                <button
                  type="button"
                  onClick={() => handleChangePayrollStatus(currentRun, "paid")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#DC5A3B]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Tandai Lunas (Paid)
                </button>
              )}
              {payrollItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportPayrollExcel}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#5D9668] bg-white px-3.5 py-2 text-xs font-extrabold text-[#1F3A2B]"
                >
                  <FileSpreadsheet className="h-4 w-4 text-[#2F855A]" />
                  Excel
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {payrollItems.map((item) => {
              const slipData = toPayslipData(item, currentRun || undefined);
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#DCE7DD] bg-white p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-extrabold">
                          {item.employee_name}
                        </h3>
                        <span className="rounded-full bg-[#E5F3E7] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#477A52]">
                          {item.employee_code}
                        </span>
                        <span className="text-[11px] font-semibold text-[#5C7265]">
                          {item.position} • {item.bank_name} {item.bank_account}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#5C7265]">
                        Hadir <strong>{item.present_days} hr</strong> • Lembur{" "}
                        <strong>{item.overtime_hours} jam</strong> • Telat{" "}
                        <strong>{item.late_count}×</strong> • Pokok {formatRp(item.base_pay)} +
                        Tunjangan {formatRp(item.allowance_pay)} + Lembur{" "}
                        {formatRp(item.overtime_pay)} + Bonus {formatRp(item.bonus_pay)} − Potongan{" "}
                        {formatRp(item.total_deductions)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="mr-2 text-right">
                        <p className="text-[10px] font-bold uppercase text-[#5C7265]">
                          Gaji Bersih (THP)
                        </p>
                        <p className="font-display tabular-nums text-lg font-extrabold text-[#2F855A]">
                          {formatRp(item.net_pay)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setEditPayItem(item);
                          setPBonus(String(item.bonus_pay));
                          setPKasbon(String(item.cash_advance_deduction));
                          setPOther(String(item.other_deduction));
                          setPNotes(item.notes);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 text-[11px] font-extrabold text-[#1F3A2B] hover:bg-[#E5F3E7]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Bonus / Kasbon
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          openPayslipPrintWindow(slipData, session.user.full_name)
                        }
                        className="inline-flex items-center gap-1 rounded-xl bg-[#5D9668] px-3 py-2 text-[11px] font-extrabold text-white hover:bg-[#477A52]"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Print / PDF Slip
                      </button>

                      <a
                        href={buildPayslipWhatsAppUrl(slipData)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl bg-[#25D366] px-3 py-2 text-[11px] font-extrabold text-white hover:brightness-95"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Kirim WA
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: PENGATURAN GPS GEOFENCING & FACE DETECTION */}
      {activeTab === "settings" && attSettings && (
        <form
          onSubmit={handleSaveAttendanceSettings}
          className="max-w-3xl space-y-5 rounded-2xl border border-[#DCE7DD] bg-white p-5 text-xs sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE7DD] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E5F3E7] text-[#477A52]">
                <MapPin className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-extrabold">
                  Pengaturan Absensi GPS (Geofencing) &amp; Face Detection
                </h2>
                <p className="text-[11px] text-[#5C7265]">
                  Atur titik koordinat kafe, jarak radius maksimal, dan wajib deteksi wajah saat karyawan absen via ponsel di <code>/attendance</code>.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={locatingGps}
              onClick={handleDetectCurrentGps}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 py-2 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
            >
              <Crosshair className="h-3.5 w-3.5" />
              {locatingGps ? "Mendeteksi GPS..." : "Ambil Lokasi GPS Saya Sekarang"}
            </button>
          </div>

          <label className="block font-bold">
            Label Lokasi Kafe
            <input
              value={attSettings.location_label}
              onChange={(e) =>
                setAttSettings({ ...attSettings, location_label: e.target.value })
              }
              className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block font-bold">
              Latitude (Garis Lintang)
              <input
                type="number"
                step="0.000001"
                value={attSettings.cafe_latitude}
                onChange={(e) =>
                  setAttSettings({
                    ...attSettings,
                    cafe_latitude: parseFloat(e.target.value) || 0,
                  })
                }
                className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-mono font-bold"
              />
            </label>
            <label className="block font-bold">
              Longitude (Garis Bujur)
              <input
                type="number"
                step="0.000001"
                value={attSettings.cafe_longitude}
                onChange={(e) =>
                  setAttSettings({
                    ...attSettings,
                    cafe_longitude: parseFloat(e.target.value) || 0,
                  })
                }
                className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-mono font-bold"
              />
            </label>
            <label className="block font-bold">
              Radius Maksimal Absen (Meter)
              <input
                type="number"
                min={20}
                max={5000}
                value={attSettings.max_radius_meters}
                onChange={(e) =>
                  setAttSettings({
                    ...attSettings,
                    max_radius_meters: Number(e.target.value) || 100,
                  })
                }
                className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-extrabold"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#B7D5F0] bg-[#E3F0FB]/50 px-3.5 py-2.5">
            <span className="font-bold text-[#1D4ED8]">
              Cek titik koordinat kafe di Google Maps:
            </span>
            <a
              href={`https://www.google.com/maps?q=${attSettings.cafe_latitude},${attSettings.cafe_longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-white px-3 py-1 font-extrabold text-[#1D4ED8] shadow-2xs"
            >
              Buka Google Maps ↗
            </a>
          </div>

          <div className="grid gap-3 rounded-2xl border border-[#B8DABF] bg-[#E5F3E7]/50 p-4 sm:grid-cols-2">
            <label className="flex items-start gap-2.5 font-bold">
              <input
                type="checkbox"
                checked={attSettings.require_gps}
                onChange={(e) =>
                  setAttSettings({ ...attSettings, require_gps: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 accent-[#5D9668]"
              />
              <span>
                Wajib Aktifkan GPS Ponsel
                <span className="block text-[10px] font-normal text-[#5C7265]">
                  Sistem mengukur jarak Haversine karyawan ke titik kafe
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 font-bold">
              <input
                type="checkbox"
                checked={attSettings.strict_radius_block}
                onChange={(e) =>
                  setAttSettings({
                    ...attSettings,
                    strict_radius_block: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 accent-[#EE6C4D]"
              />
              <span>
                Blokir Otomatis Jika Di Luar Radius
                <span className="block text-[10px] font-normal text-[#5C7265]">
                  Tolak absen dari luar kafe (anti titip absen dari rumah)
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 font-bold">
              <input
                type="checkbox"
                checked={attSettings.require_face_detection}
                onChange={(e) =>
                  setAttSettings({
                    ...attSettings,
                    require_face_detection: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 accent-[#5D9668]"
              />
              <span>
                Wajib Face Detection + Foto Selfie
                <span className="block text-[10px] font-normal text-[#5C7265]">
                  Wajah harus terdeteksi di kamera depan &amp; tersimpan sebagai bukti
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 font-bold">
              <input
                type="checkbox"
                checked={attSettings.allow_self_service_portal}
                onChange={(e) =>
                  setAttSettings({
                    ...attSettings,
                    allow_self_service_portal: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 accent-[#5D9668]"
              />
              <span>
                Izinkan Portal Mandiri Karyawan (/attendance)
                <span className="block text-[10px] font-normal text-[#5C7265]">
                  Karyawan bebas login dengan PIN untuk absen &amp; unduh slip gaji
                </span>
              </span>
            </label>
          </div>

          <label className="block max-w-xs font-bold">
            Toleransi Keterlambatan Shift (Menit)
            <input
              type="number"
              min={0}
              max={120}
              value={attSettings.late_tolerance_minutes}
              onChange={(e) =>
                setAttSettings({
                  ...attSettings,
                  late_tolerance_minutes: Number(e.target.value) || 0,
                })
              }
              className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-extrabold"
            />
          </label>

          <button
            disabled={savingSettings}
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-[#EE6C4D] px-6 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-[#DC5A3B] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {savingSettings ? "Menyimpan..." : "Simpan Pengaturan Absensi GPS & Face"}
          </button>
        </form>
      )}

      {/* Modal Tambah / Edit Karyawan */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/65 p-3 backdrop-blur-xs">
          <form
            onSubmit={handleSaveEmployee}
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-5 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
              <h3 className="font-display text-lg font-extrabold">
                {editingEmp ? `Edit Karyawan: ${editingEmp.full_name}` : "Tambah Karyawan Baru"}
              </h3>
              <button type="button" onClick={() => setEmpModalOpen(false)}>
                <X className="h-5 w-5 text-[#5C7265]" />
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="font-bold">
                Nama Lengkap *
                <input
                  required
                  value={eName}
                  onChange={(e) => setEName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Jabatan *
                <input
                  required
                  value={ePos}
                  onChange={(e) => setEPos(e.target.value)}
                  placeholder="Barista / Kasir / Koki / Server..."
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Status Kerja
                <select
                  value={eStatus}
                  onChange={(e) => setEStatus(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
                >
                  <option value="Tetap">Karyawan Tetap</option>
                  <option value="Kontrak">Kontrak</option>
                  <option value="Part-Time">Part-Time / Harian</option>
                </select>
              </label>
              <label className="font-bold">
                No. WhatsApp
                <input
                  value={ePhone}
                  onChange={(e) => setEPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Skema Gaji
                <select
                  value={eSalType}
                  onChange={(e) =>
                    setESalType(e.target.value as "monthly" | "daily" | "hourly")
                  }
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
                >
                  <option value="monthly">Bulanan</option>
                  <option value="daily">Harian (Per Hari Hadir)</option>
                  <option value="hourly">Per Jam (Part-Time)</option>
                </select>
              </label>
              <label className="font-bold">
                Gaji Pokok / Tarif Dasar (Rp)
                <input
                  type="number"
                  min={0}
                  required
                  value={eBase}
                  onChange={(e) => setEBase(e.target.value)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-extrabold"
                />
              </label>
              <label className="font-bold">
                Tunjangan Makan/Transport per Hari (Rp)
                <input
                  type="number"
                  min={0}
                  value={eAllow}
                  onChange={(e) => setEAllow(e.target.value)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Tarif Lembur per Jam (Rp)
                <input
                  type="number"
                  min={0}
                  value={eOt}
                  onChange={(e) => setEOt(e.target.value)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Potongan Telat per Kejadian (Rp)
                <input
                  type="number"
                  min={0}
                  value={eLate}
                  onChange={(e) => setELate(e.target.value)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                PIN Absen &amp; Portal Slip Gaji {editingEmp ? "(opsional ganti)" : "*"}
                <input
                  type="password"
                  required={!editingEmp}
                  value={ePin}
                  onChange={(e) => setEPin(e.target.value)}
                  placeholder="Min. 4 digit angka"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-mono"
                />
              </label>
              <label className="font-bold">
                Shift Mulai (WIB)
                <input
                  type="time"
                  value={eStart}
                  onChange={(e) => setEStart(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Shift Selesai (WIB)
                <input
                  type="time"
                  value={eEnd}
                  onChange={(e) => setEEnd(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Nama Bank
                <input
                  value={eBank}
                  onChange={(e) => setEBank(e.target.value)}
                  placeholder="BCA / BRI / Mandiri"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Nomor Rekening
                <input
                  value={eRek}
                  onChange={(e) => setERek(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-mono"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-[#DCE7DD] pt-4">
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2 font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEmp}
                className="rounded-xl bg-[#EE6C4D] px-5 py-2 font-extrabold text-white hover:bg-[#DC5A3B]"
              >
                {savingEmp ? "Menyimpan..." : "Simpan Karyawan"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Absen Manual / Izin / Sakit */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleManualAttendance}
            className="max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-5 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-2.5">
              <h3 className="font-display text-base font-extrabold">
                Catat Izin / Sakit / Koreksi Absen
              </h3>
              <button type="button" onClick={() => setManualOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block font-bold">
              Karyawan
              <select
                value={mEmpId}
                onChange={(e) => setMEmpId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.employee_code} — {e.full_name}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="font-bold">
                Tanggal
                <input
                  type="date"
                  value={mDate}
                  onChange={(e) => setMDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Status
                <select
                  value={mStatus}
                  onChange={(e) =>
                    setMStatus(e.target.value as AttendanceRecord["status"])
                  }
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
                >
                  <option value="present">Hadir (Koreksi)</option>
                  <option value="late">Terlambat</option>
                  <option value="permission">Izin</option>
                  <option value="sick">Sakit</option>
                  <option value="leave">Cuti</option>
                  <option value="absent">Alpha (Tanpa Keterangan)</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="font-bold">
                Durasi Kerja (Menit)
                <input
                  type="number"
                  value={mWorkMins}
                  onChange={(e) => setMWorkMins(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Lembur (Menit)
                <input
                  type="number"
                  value={mOtMins}
                  onChange={(e) => setMOtMins(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
            </div>
            <label className="block font-bold">
              Catatan
              <input
                value={mNotes}
                onChange={(e) => setMNotes(e.target.value)}
                placeholder="Mis. Surat dokter / Lupa tap pulang"
                className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
              />
            </label>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#5D9668] py-2.5 font-extrabold text-white hover:bg-[#477A52]"
            >
              Simpan Absensi Manual
            </button>
          </form>
        </div>
      )}

      {/* Modal Edit Bonus & Kasbon */}
      {editPayItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleUpdatePayrollItem}
            className="max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-5 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-2.5">
              <h3 className="font-display text-base font-extrabold">
                Bonus &amp; Kasbon — {editPayItem.employee_name}
              </h3>
              <button type="button" onClick={() => setEditPayItem(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block font-bold">
              Bonus / Insentif / Service Charge (Rp)
              <input
                type="number"
                min={0}
                value={pBonus}
                onChange={(e) => setPBonus(e.target.value)}
                className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-extrabold"
              />
            </label>
            <label className="block font-bold">
              Potongan Kasbon / Pinjaman (Rp)
              <input
                type="number"
                min={0}
                value={pKasbon}
                onChange={(e) => setPKasbon(e.target.value)}
                className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-extrabold"
              />
            </label>
            <label className="block font-bold">
              Potongan Lainnya (Rp)
              <input
                type="number"
                min={0}
                value={pOther}
                onChange={(e) => setPOther(e.target.value)}
                className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
              />
            </label>
            <label className="block font-bold">
              Catatan Slip Gaji
              <input
                value={pNotes}
                onChange={(e) => setPNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
              />
            </label>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#EE6C4D] py-2.5 font-extrabold text-white hover:bg-[#DC5A3B]"
            >
              Simpan &amp; Hitung Ulang Gaji
            </button>
          </form>
        </div>
      )}

      {/* Photo Selfie Evidence Preview Modal */}
      {photoPreviewUrl && (
        <div
          onClick={() => setPhotoPreviewUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <div className="relative max-w-md overflow-hidden rounded-3xl border-2 border-white/25 bg-[#1F3A2B] p-3">
            <img
              src={photoPreviewUrl}
              alt="Bukti Foto Selfie Absen"
              className="max-h-[75vh] w-full rounded-2xl object-contain"
            />
            <p className="mt-2 text-center text-xs font-bold text-white">
              Bukti Foto Selfie Face-Detection Absensi • Klik di mana saja untuk menutup
            </p>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
