"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  Camera,
  CheckCircle2,
  Clock,
  Coffee,
  Download,
  Fingerprint,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { apiFetch, formatRp } from "@/lib/api";
import { useCafeBrand } from "@/lib/brand";
import { CafeBrandLogo } from "@/components/CafeBrandLogo";
import {
  openPayslipPrintWindow,
  type PayslipPrintData,
} from "@/components/PayslipPrintHelper";

interface AttendanceSettings {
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

interface RosterItem {
  id: string;
  employee_code: string;
  full_name: string;
  position: string;
  shift_start: string;
  shift_end: string;
  today_status?: string | null;
  clock_in_at?: string | null;
  clock_out_at?: string | null;
}

interface AttendanceRecord {
  id: string;
  work_date: string;
  status: string;
  clock_in_at?: string | null;
  clock_out_at?: string | null;
  late_minutes: number;
  work_minutes: number;
  overtime_minutes: number;
  clock_in_distance_m?: number | null;
  clock_in_photo_url?: string | null;
  face_verified: boolean;
  face_confidence: number;
  out_of_radius: boolean;
  notes?: string | null;
}

interface EmployeePayslipView {
  item: {
    id: string;
    employee_code: string;
    employee_name: string;
    position: string;
    bank_name: string;
    bank_account: string;
    phone: string;
    salary_type: string;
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
  };
  run_status: "draft" | "approved" | "paid";
  period_label: string;
  payment_method: string;
  approved_by?: string | null;
  paid_at?: string | null;
  tenant_name: string;
  tenant_logo_url?: string;
  branch_name: string;
  branch_address: string;
}

interface PortalSessionData {
  employee: {
    id: string;
    employee_code: string;
    full_name: string;
    position: string;
    shift_start: string;
    shift_end: string;
  };
  branch_name: string;
  tenant_name: string;
  tenant_logo_url?: string;
  settings: AttendanceSettings;
  today_record?: AttendanceRecord | null;
  recent_attendance: AttendanceRecord[];
  payslips: EmployeePayslipView[];
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Lightweight, 100% offline-capable Face Detection analyzer on a Canvas center oval:
 * Checks skin-tone pixel distribution + luminance + facial contrast variance
 * so blank walls or covered lenses fail verification while a real face passes reliably.
 */
function analyzeFaceOnCanvas(canvas: HTMLCanvasElement): {
  detected: boolean;
  confidence: number;
  reason: string;
} {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { detected: false, confidence: 0, reason: "Canvas tidak siap" };
  const w = canvas.width;
  const h = canvas.height;
  // Inspect central face oval region (25%..75% X, 15%..80% Y)
  const rx = Math.floor(w * 0.25);
  const ry = Math.floor(h * 0.15);
  const rw = Math.floor(w * 0.5);
  const rh = Math.floor(h * 0.65);
  const data = ctx.getImageData(rx, ry, rw, rh).data;

  let total = 0;
  let skinPixels = 0;
  let sumLum = 0;
  let sumLumSq = 0;

  for (let i = 0; i < data.length; i += 16) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    sumLum += lum;
    sumLumSq += lum * lum;
    total += 1;

    // Inclusive YCbCr skin-tone chrominance range (works across all Southeast Asian & global skin tones)
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    if (lum > 35 && lum < 245 && cb >= 75 && cb <= 132 && cr >= 130 && cr <= 178) {
      skinPixels += 1;
    }
  }

  if (total === 0) return { detected: false, confidence: 0, reason: "Gambar kosong" };
  const meanLum = sumLum / total;
  const variance = sumLumSq / total - meanLum * meanLum;
  const stdDev = Math.sqrt(Math.max(0, variance));
  const skinRatio = skinPixels / total;

  if (meanLum < 28) {
    return { detected: false, confidence: 15, reason: "Terlalu gelap — arahkan ke cahaya" };
  }
  if (stdDev < 14) {
    return { detected: false, confidence: 20, reason: "Kamera tertutup / tidak ada detail wajah" };
  }
  if (skinRatio < 0.11) {
    return {
      detected: false,
      confidence: Math.round(skinRatio * 400),
      reason: "Posisikan wajah tepat di dalam bingkai oval",
    };
  }

  const conf = Math.min(98, Math.max(76, Math.round(68 + skinRatio * 65 + Math.min(12, stdDev / 4))));
  return { detected: true, confidence: conf, reason: "Wajah terdeteksi jelas" };
}

export default function EmployeeSelfServicePortalPage() {
  const brand = useCafeBrand();
  const [tenantName, setTenantName] = useState("Pendopo Coffee");
  const [tenantLogoUrl, setTenantLogoUrl] = useState("");
  const [settings, setSettings] = useState<AttendanceSettings | null>(null);
  const [roster, setRoster] = useState<RosterItem[]>([]);
  const [nowClock, setNowClock] = useState("");

  // Employee Login state
  const [selectedEmpId, setSelectedEmpId] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [portal, setPortal] = useState<PortalSessionData | null>(null);
  const [activePin, setActivePin] = useState("");
  const [portalTab, setPortalTab] = useState<"clock" | "history" | "payslips">("clock");

  // GPS State
  const [gpsLat, setGpsLat] = useState<number | null>(null);
  const [gpsLng, setGpsLng] = useState<number | null>(null);
  const [gpsDistance, setGpsDistance] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>("Membaca lokasi GPS...");
  const [gpsLoading, setGpsLoading] = useState(false);

  // Camera + Face Detection State
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraFallbackMode, setCameraFallbackMode] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [faceConfidence, setFaceConfidence] = useState(0);
  const [faceMessage, setFaceMessage] = useState("Nyalakan kamera depan untuk verifikasi wajah");
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);

  const [submittingClock, setSubmittingClock] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    const tick = () =>
      setNowClock(
        new Date().toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    apiFetch<{
      tenant_name: string;
      tenant_logo_url?: string;
      settings: AttendanceSettings;
      roster: RosterItem[];
    }>("/attendance/config")
      .then((res) => {
        setTenantName(res.tenant_name);
        setTenantLogoUrl(res.tenant_logo_url || "");
        setSettings(res.settings);
        setRoster(res.roster);
        if (res.roster.length > 0) setSelectedEmpId(res.roster[0].id);
      })
      .catch(() => {});
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const refreshGps = useCallback(
    (cfg: AttendanceSettings | null) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setGpsStatus("Perangkat tidak mendukung GPS.");
        return;
      }
      setGpsLoading(true);
      setGpsStatus("Mencari sinyal GPS presisi tinggi...");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setGpsLat(lat);
          setGpsLng(lng);
          if (cfg) {
            const d = Math.round(
              haversineMeters(lat, lng, cfg.cafe_latitude, cfg.cafe_longitude)
            );
            setGpsDistance(d);
            setGpsStatus(
              d <= cfg.max_radius_meters
                ? `✓ Di dalam radius kafe (${d} m / maks ${cfg.max_radius_meters} m)`
                : `⚠️ Di luar radius kafe (${d} m / maks ${cfg.max_radius_meters} m)`
            );
          } else {
            setGpsStatus(`GPS aktif (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
          }
          setGpsLoading(false);
        },
        (err) => {
          setGpsLoading(false);
          setGpsStatus(
            `GPS belum terbaca (${err.message}). Izinkan akses lokasi di browser HP Anda.`
          );
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    },
    []
  );

  const startCamera = useCallback(async () => {
    setCapturedPhoto(null);
    setFaceDetected(false);
    setFaceConfidence(0);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraFallbackMode(true);
      setFaceMessage(
        "Kamera live butuh HTTPS — gunakan tombol 'Ambil Foto Selfie Kamera HP' di bawah."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setCameraFallbackMode(false);
      setFaceMessage("Posisikan wajah di dalam bingkai oval...");
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);
    } catch {
      setCameraFallbackMode(true);
      setFaceMessage(
        "Kamera live diblokir/HTTP lokal — gunakan tombol 'Ambil Foto Selfie Kamera HP' di bawah."
      );
    }
  }, []);

  // Periodic live face scan when camera stream is active
  useEffect(() => {
    if (!cameraActive || capturedPhoto) return;
    const interval = setInterval(async () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      canvas.width = 320;
      canvas.height = 320;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, 320, 320);

      // 1. Try native Chrome/Android FaceDetector API if supported
      const win = window as unknown as {
        FaceDetector?: new (opts?: { fastMode?: boolean }) => {
          detect: (img: HTMLCanvasElement) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
        };
      };
      if (typeof win.FaceDetector === "function") {
        try {
          const detector = new win.FaceDetector({ fastMode: true });
          const faces = await detector.detect(canvas);
          if (faces.length > 0) {
            setFaceDetected(true);
            setFaceConfidence(96);
            setFaceMessage("✓ Wajah terverifikasi (Native FaceDetector)");
            return;
          }
        } catch {
          // fallback to canvas analyzer
        }
      }

      // 2. Universal offline Canvas Face Analyzer
      const res = analyzeFaceOnCanvas(canvas);
      setFaceDetected(res.detected);
      setFaceConfidence(res.confidence);
      setFaceMessage(res.detected ? `✓ ${res.reason} (${res.confidence}%)` : res.reason);
    }, 600);

    return () => clearInterval(interval);
  }, [cameraActive, capturedPhoto]);

  function captureSelfieFromLiveVideo(): string | null {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return null;
    canvas.width = 360;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, 360, 360);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
    setCapturedPhoto(dataUrl);
    return dataUrl;
  }

  function handleFallbackPhotoFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement("canvas");
        canvas.width = 360;
        canvas.height = 360;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 360, 360);
        const res = analyzeFaceOnCanvas(canvas);
        const compressed = canvas.toDataURL("image/jpeg", 0.78);
        setCapturedPhoto(compressed);
        setFaceDetected(res.detected);
        setFaceConfidence(res.confidence);
        setFaceMessage(
          res.detected
            ? `✓ Wajah pada foto terverifikasi (${res.confidence}%)`
            : `⚠️ ${res.reason} — ulangi foto selfie dengan wajah jelas`
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function refreshPortalSession(empId: string, pin: string) {
    const data = await apiFetch<PortalSessionData>("/attendance/my-portal", {
      method: "POST",
      body: JSON.stringify({ employee_id: empId, pin }),
    });
    setPortal(data);
    setSettings(data.settings);
    return data;
  }

  async function handleEmployeeLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEmpId || !pinInput.trim()) return;
    setLoggingIn(true);
    setAuthError(null);
    try {
      const data = await refreshPortalSession(selectedEmpId, pinInput.trim());
      setActivePin(pinInput.trim());
      setPinInput("");
      refreshGps(data.settings);
      if (data.settings.require_face_detection) {
        startCamera();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "PIN karyawan salah!");
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleClockAction(action: "in" | "out") {
    if (!portal) return;
    setSubmittingClock(true);
    setToast(null);
    try {
      let photoPayload = capturedPhoto;
      if (cameraActive && !photoPayload) {
        photoPayload = captureSelfieFromLiveVideo();
      }
      const endpoint = action === "in" ? "/attendance/clock-in" : "/attendance/clock-out";
      await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify({
          employee_id: portal.employee.id,
          pin: activePin,
          latitude: gpsLat,
          longitude: gpsLng,
          face_verified: faceDetected,
          face_confidence: faceConfidence,
          photo_base64: photoPayload,
        }),
      });
      setToast({
        type: "ok",
        text:
          action === "in"
            ? "✅ Absen Masuk berhasil tercatat! Selamat bekerja."
            : "✅ Absen Pulang tercatat beserta jam kerja & lembur. Terima kasih!",
      });
      stopCamera();
      setCapturedPhoto(null);
      await refreshPortalSession(portal.employee.id, activePin);
    } catch (err) {
      setToast({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal mengirim absensi",
      });
    } finally {
      setSubmittingClock(false);
    }
  }

  function handleDownloadPayslip(p: EmployeePayslipView) {
    const slip: PayslipPrintData = {
      tenantName: p.tenant_name,
      tenantLogoUrl: p.tenant_logo_url || tenantLogoUrl || brand.logo_url,
      branchName: p.branch_name,
      branchAddress: p.branch_address,
      periodLabel: p.period_label,
      periodMonth: p.item.period_month,
      runStatus: p.run_status,
      paymentMethod: p.payment_method,
      approvedBy: p.approved_by,
      paidAt: p.paid_at,
      employeeCode: p.item.employee_code,
      employeeName: p.item.employee_name,
      position: p.item.position,
      bankName: p.item.bank_name,
      bankAccount: p.item.bank_account,
      phone: p.item.phone,
      salaryType: p.item.salary_type,
      presentDays: p.item.present_days,
      lateCount: p.item.late_count,
      absentDays: p.item.absent_days,
      totalWorkHours: p.item.total_work_hours,
      overtimeHours: p.item.overtime_hours,
      basePay: p.item.base_pay,
      allowancePay: p.item.allowance_pay,
      overtimePay: p.item.overtime_pay,
      bonusPay: p.item.bonus_pay,
      lateDeduction: p.item.late_deduction,
      absentDeduction: p.item.absent_deduction,
      cashAdvanceDeduction: p.item.cash_advance_deduction,
      otherDeduction: p.item.other_deduction,
      grossPay: p.item.gross_pay,
      totalDeductions: p.item.total_deductions,
      netPay: p.item.net_pay,
      notes: p.item.notes,
    };
    openPayslipPrintWindow(slip, `${p.item.employee_name} (Karyawan)`);
  }

  // Hidden offscreen canvas for face analysis & snapshot compression
  return (
    <div className="min-h-screen bg-[#FDFCF6] text-[#1F3A2B]">
      <canvas ref={canvasRef} className="hidden" />

      {/* Top Mobile-Friendly CMS Header */}
      <header className="sticky top-0 z-20 border-b border-[#B8DABF] bg-[#1F3A2B] px-4 py-3 text-white shadow-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <CafeBrandLogo
              logoUrl={tenantLogoUrl || brand.logo_url}
              cafeName={tenantName || brand.name}
              size="sm"
              variant="matcha"
            />
            <div className="min-w-0 flex-1">
              <p className="font-display truncate text-sm font-extrabold leading-tight">
                {tenantName || brand.name} — Portal Karyawan
              </p>
              <p className="truncate text-[10px] font-semibold text-[#B8DABF]">
                CMS • Absensi GPS/Wajah &amp; Slip Gaji
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="tabular-nums rounded-lg bg-black/25 px-2 py-1 text-xs font-extrabold text-[#FEF5D4]">
              {nowClock || "--:--"}
            </span>
            {portal && (
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setPortal(null);
                  setActivePin("");
                  setToast(null);
                }}
                className="rounded-lg bg-[#FCE4E4] px-2.5 py-1.5 text-[11px] font-extrabold text-[#DC2626]"
              >
                Keluar
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6">
        {!portal ? (
          /* EMPLOYEE SELF-SERVICE LOGIN CARD */
          <form
            onSubmit={handleEmployeeLogin}
            className="space-y-4 rounded-3xl border-2 border-[#B8DABF] bg-white p-6 shadow-md"
          >
            <div className="text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3E7] text-[#477A52]">
                <Fingerprint className="h-8 w-8" />
              </div>
              <h1 className="font-display mt-3 text-xl font-extrabold">
                Masuk Portal Karyawan CMS
              </h1>
              <p className="mt-1 text-xs text-[#5C7265]">
                Absen Masuk/Pulang pakai GPS &amp; Face Detection serta unduh Slip Gaji PDF langsung dari ponsel Anda.
              </p>
            </div>

            {authError && (
              <div className="rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] px-3.5 py-2.5 text-xs font-bold text-[#DC2626]">
                {authError}
              </div>
            )}

            <label className="block text-xs font-bold">
              Pilih Nama Karyawan
              <select
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                className="mt-1.5 w-full rounded-2xl border-2 border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-3 text-sm font-extrabold text-[#1F3A2B]"
              >
                {roster.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.employee_code} — {r.full_name} ({r.position})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-bold">
              PIN Absen Karyawan
              <input
                type="password"
                inputMode="numeric"
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Masukkan 4–6 digit PIN Anda"
                className="mt-1.5 w-full rounded-2xl border-2 border-[#DCE7DD] bg-[#FDFCF6] px-4 py-3 text-center font-mono text-lg font-extrabold tracking-widest"
              />
            </label>

            <button
              disabled={loggingIn}
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#EE6C4D] py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-[#DC5A3B] disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              {loggingIn ? "Memverifikasi PIN..." : "Masuk Portal Karyawan"}
            </button>

            <div className="rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3 text-[11px] text-[#5C7265]">
              <p className="font-extrabold text-[#1F3A2B]">PIN Demo Karyawan:</p>
              <p className="mt-0.5">
                EMP-001 Arif (`1122`) • EMP-002 Rina (`1234`) • EMP-003 Dimas (`2222`) • EMP-004 Budi (`5678`) • EMP-005 Nadia (`3333`)
              </p>
            </div>

            <div className="text-center">
              <Link href="/" className="text-xs font-bold text-[#5C7265] hover:underline">
                ← Kembali ke Website Kafe
              </Link>
            </div>
          </form>
        ) : (
          /* LOGGED-IN EMPLOYEE DASHBOARD */
          <div className="space-y-5">
            {/* Employee Welcome Banner */}
            <div className="rounded-3xl border-2 border-[#5D9668] bg-gradient-to-r from-[#1F3A2B] via-[#264D38] to-[#1F3A2B] p-5 text-white shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF5D4] px-2.5 py-0.5 text-[10px] font-extrabold text-[#1F3A2B]">
                    <UserCheck className="h-3 w-3" />
                    {portal.employee.employee_code} • {portal.employee.position}
                  </span>
                  <h2 className="font-display mt-1.5 text-xl font-extrabold">
                    Halo, {portal.employee.full_name}
                  </h2>
                  <p className="text-xs text-[#B8DABF]">
                    {portal.branch_name} • Shift {portal.employee.shift_start}–
                    {portal.employee.shift_end} WIB
                  </p>
                </div>
                <div className="rounded-2xl bg-white/10 px-3.5 py-2 text-right text-xs">
                  <p className="text-[10px] text-[#B8DABF]">Status Hari Ini</p>
                  <p className="font-extrabold text-[#FEF5D4]">
                    {portal.today_record?.clock_out_at
                      ? "Sudah Pulang ✓"
                      : portal.today_record?.clock_in_at
                      ? "Sedang Bertugas"
                      : "Belum Absen Masuk"}
                  </p>
                </div>
              </div>
            </div>

            {toast && (
              <div
                className={`rounded-2xl border-2 px-4 py-3 text-xs font-extrabold ${
                  toast.type === "ok"
                    ? "border-[#5D9668] bg-[#E5F3E7] text-[#1F3A2B]"
                    : "border-[#F3BFC2] bg-[#FCE4E4] text-[#DC2626]"
                }`}
              >
                {toast.text}
              </div>
            )}

            {/* 3 Mobile Tabs */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#DCE7DD] bg-white p-1.5">
              {[
                { id: "clock", label: "Absen GPS", icon: ScanFace },
                { id: "history", label: "Riwayat", icon: Clock },
                {
                  id: "payslips",
                  label: `Slip Gaji (${portal.payslips.length})`,
                  icon: Banknote,
                },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPortalTab(id as "clock" | "history" | "payslips")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition ${
                    portalTab === id
                      ? "bg-[#5D9668] text-white shadow-xs"
                      : "text-[#5C7265] hover:bg-[#E5F3E7]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {/* TAB 1: ABSENSI GPS + FACE DETECTION */}
            {portalTab === "clock" && (
              <div className="space-y-4">
                {/* 1. GPS Geofencing Radar Card */}
                <div className="rounded-2xl border-2 border-[#B8DABF] bg-white p-4 text-xs shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-extrabold">
                      <MapPin className="h-4 w-4 text-[#EE6C4D]" />
                      <span>Verifikasi Lokasi GPS Kafe</span>
                    </div>
                    <button
                      type="button"
                      disabled={gpsLoading}
                      onClick={() => refreshGps(settings)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#E5F3E7] px-2.5 py-1.5 text-[11px] font-extrabold text-[#1F3A2B]"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${gpsLoading ? "animate-spin" : ""}`}
                      />
                      Refresh GPS
                    </button>
                  </div>
                  <p
                    className={`mt-2 rounded-xl px-3 py-2 font-bold ${
                      gpsDistance !== null &&
                      settings &&
                      gpsDistance <= settings.max_radius_meters
                        ? "bg-[#E5F3E7] text-[#2F855A]"
                        : "bg-[#FEF5D4] text-[#92400E]"
                    }`}
                  >
                    {gpsStatus}
                  </p>
                  <p className="mt-1.5 text-[10px] text-[#5C7265]">
                    Titik Kafe: {settings?.location_label} • Batas Radius:{" "}
                    <strong>{settings?.max_radius_meters || 150} meter</strong>
                  </p>
                </div>

                {/* 2. Live Camera + Face Detection Card */}
                <div className="rounded-2xl border-2 border-[#B7D5F0] bg-white p-4 text-xs shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-extrabold">
                      <ScanFace className="h-4 w-4 text-[#1D4ED8]" />
                      <span>Verifikasi Wajah (Face Detection)</span>
                    </div>
                    {!cameraActive && (
                      <button
                        type="button"
                        onClick={startCamera}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#1D4ED8] px-3 py-1.5 text-[11px] font-extrabold text-white"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Buka Kamera
                      </button>
                    )}
                  </div>

                  {/* Camera Viewport with Oval Face Guide */}
                  <div className="relative mx-auto mt-3 flex aspect-square max-w-[300px] items-center justify-center overflow-hidden rounded-3xl border-4 border-[#DCE7DD] bg-[#13261C]">
                    {capturedPhoto ? (
                      <img
                        src={capturedPhoto}
                        alt="Selfie Absen"
                        className="h-full w-full object-cover"
                      />
                    ) : cameraActive ? (
                      <>
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          className="h-full w-full scale-x-[-1] object-cover"
                        />
                        {/* Animated Face Oval Guide */}
                        <div
                          className={`pointer-events-none absolute inset-6 rounded-full border-4 border-dashed transition ${
                            faceDetected ? "border-[#86EFAC]" : "border-[#FEF5D4]/80"
                          }`}
                        />
                      </>
                    ) : (
                      <div className="p-6 text-center text-white/80">
                        <ScanFace className="mx-auto h-12 w-12 text-[#B8DABF]" />
                        <p className="mt-2 text-xs font-bold">
                          Kamera depan belum aktif
                        </p>
                      </div>
                    )}
                  </div>

                  <p
                    className={`mt-3 rounded-xl px-3 py-2 text-center font-extrabold ${
                      faceDetected
                        ? "bg-[#E5F3E7] text-[#2F855A]"
                        : "bg-[#FEF5D4] text-[#92400E]"
                    }`}
                  >
                    {faceMessage}
                  </p>

                  {/* Mobile Native Selfie Fallback (especially useful on HTTP LAN IP!) */}
                  {(cameraFallbackMode || !cameraActive) && (
                    <div className="mt-2.5 text-center">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-2 border-[#5D9668] bg-[#E5F3E7] px-4 py-2 text-xs font-extrabold text-[#1F3A2B]">
                        <Camera className="h-4 w-4 text-[#477A52]" />
                        Ambil Foto Selfie Kamera HP
                        <input
                          type="file"
                          accept="image/*"
                          capture="user"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleFallbackPhotoFile(f);
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* 3. Clock-In & Clock-Out Buttons */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={
                      submittingClock || Boolean(portal.today_record?.clock_in_at)
                    }
                    onClick={() => handleClockAction("in")}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#5D9668] py-4 text-sm font-extrabold text-white shadow-md transition hover:bg-[#477A52] disabled:opacity-45"
                  >
                    <LogIn className="h-5 w-5" />
                    Absen Masuk
                  </button>
                  <button
                    type="button"
                    disabled={
                      submittingClock ||
                      !portal.today_record?.clock_in_at ||
                      Boolean(portal.today_record?.clock_out_at)
                    }
                    onClick={() => handleClockAction("out")}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#EE6C4D] py-4 text-sm font-extrabold text-white shadow-md transition hover:bg-[#DC5A3B] disabled:opacity-45"
                  >
                    <LogOut className="h-5 w-5" />
                    Absen Pulang
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: RIWAYAT ABSENSI PRIBADI */}
            {portalTab === "history" && (
              <div className="space-y-2.5">
                {portal.recent_attendance.length === 0 ? (
                  <div className="rounded-2xl border border-[#DCE7DD] bg-white p-8 text-center text-xs text-[#5C7265]">
                    Belum ada riwayat absensi tercatat.
                  </div>
                ) : (
                  portal.recent_attendance.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#DCE7DD] bg-white p-3.5 text-xs"
                    >
                      <div>
                        <p className="font-mono font-extrabold">{rec.work_date}</p>
                        <p className="text-[11px] text-[#5C7265]">
                          Masuk:{" "}
                          {rec.clock_in_at
                            ? new Date(rec.clock_in_at).toLocaleTimeString("id-ID", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "-"}{" "}
                          • Pulang:{" "}
                          {rec.clock_out_at
                            ? new Date(rec.clock_out_at).toLocaleTimeString("id-ID", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "-"}
                        </p>
                      </div>
                      <div className="text-right">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            rec.status === "present"
                              ? "bg-[#E5F3E7] text-[#2F855A]"
                              : rec.status === "late"
                              ? "bg-[#FEF5D4] text-[#92400E]"
                              : "bg-[#E3F0FB] text-[#1D4ED8]"
                          }`}
                        >
                          {rec.status === "present"
                            ? "Hadir"
                            : rec.status === "late"
                            ? `Telat ${rec.late_minutes}m`
                            : rec.status}
                        </span>
                        {typeof rec.clock_in_distance_m === "number" && (
                          <p className="mt-0.5 text-[10px] text-[#5C7265]">
                            GPS {rec.clock_in_distance_m}m{" "}
                            {rec.face_verified ? "• Face✓" : ""}
                          </p>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 3: SLIP GAJI SAYA (DOWNLOAD PDF LANGSUNG DARI HP!) */}
            {portalTab === "payslips" && (
              <div className="space-y-3">
                {portal.payslips.length === 0 ? (
                  <div className="rounded-2xl border-2 border-dashed border-[#DCE7DD] bg-white p-8 text-center text-xs text-[#5C7265]">
                    <Banknote className="mx-auto h-9 w-9 text-[#5D9668]" />
                    <p className="mt-2 font-extrabold text-[#1F3A2B]">
                      Belum Ada Slip Gaji Diterbitkan
                    </p>
                    <p className="mt-1">
                      Slip gaji Anda akan otomatis muncul di sini begitu Admin/Direktur menghitung payroll bulanan.
                    </p>
                  </div>
                ) : (
                  portal.payslips.map((p) => (
                    <div
                      key={p.item.id}
                      className="rounded-2xl border-2 border-[#B8DABF] bg-white p-4 text-xs shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span
                            className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                              p.run_status === "paid"
                                ? "bg-[#E5F3E7] text-[#2F855A]"
                                : p.run_status === "approved"
                                ? "bg-[#E3F0FB] text-[#1D4ED8]"
                                : "bg-[#FEF5D4] text-[#92400E]"
                            }`}
                          >
                            {p.run_status === "paid"
                              ? "✓ Lunas / Dibayarkan"
                              : p.run_status === "approved"
                              ? "Disetujui Direktur"
                              : "Draft"}
                          </span>
                          <h3 className="font-display mt-1 text-base font-extrabold">
                            Slip Gaji — {p.period_label}
                          </h3>
                          <p className="text-[11px] text-[#5C7265]">
                            Hadir {p.item.present_days} hr • Lembur {p.item.overtime_hours} jam •{" "}
                            {p.item.bank_name} {p.item.bank_account}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-bold text-[#5C7265]">
                            Gaji Bersih (THP)
                          </p>
                          <p className="font-display tabular-nums text-xl font-extrabold text-[#2F855A]">
                            {formatRp(p.item.net_pay)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#FDFCF6] p-2.5 text-[11px]">
                        <div>
                          Penerimaan Bruto:{" "}
                          <strong className="tabular-nums">
                            {formatRp(p.item.gross_pay)}
                          </strong>
                        </div>
                        <div className="text-right text-[#DC2626]">
                          Total Potongan:{" "}
                          <strong className="tabular-nums">
                            -{formatRp(p.item.total_deductions)}
                          </strong>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDownloadPayslip(p)}
                        className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#EE6C4D] py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#DC5A3B]"
                      >
                        <Download className="h-4 w-4" />
                        Download / Cetak Slip Gaji (PDF)
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
