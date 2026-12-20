"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  KeyRound,
  Link2,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/api";
import type { Branch } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

interface AdminDeviceView {
  id: string;
  branch_id?: string | null;
  branch_name?: string | null;
  name: string;
  scope: "pos" | "kds" | "both" | string;
  device_fingerprint: string;
  is_active: boolean;
  created_by: string;
  created_at: string;
  last_seen_at: string;
}

interface PairingCodeView {
  id: string;
  code: string;
  device_name: string;
  scope: "pos" | "kds" | "both" | string;
  created_by: string;
  expires_at: string;
  used: boolean;
}

interface DevicesOverview {
  device_lock_enabled: boolean;
  local_only_pos_kds: boolean;
  devices: AdminDeviceView[];
  active_pairing_codes: PairingCodeView[];
}

export default function AdminDevicesPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Pendaftaran & Kunci Perangkat POS/KDS"
    >
      {(session, logout) => (
        <AdminDevicesContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function AdminDevicesContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const isOwner =
    session.user.role === "owner" || session.user.role === "super_admin";

  const [data, setData] = useState<DevicesOverview | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [deviceName, setDeviceName] = useState("");
  const [scope, setScope] = useState<"pos" | "kds" | "both">("pos");
  const [branchId, setBranchId] = useState("");
  const [creating, setCreating] = useState(false);
  const [togglingPolicy, setTogglingPolicy] = useState(false);
  const [latestCode, setLatestCode] = useState<PairingCodeView | null>(null);
  const [shareTarget, setShareTarget] = useState<"pos" | "kds">("pos");
  const [shareOrigin, setShareOrigin] = useState<string>("");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const current = window.location.origin;
    const isLoopback =
      window.location.hostname === "127.0.0.1" ||
      window.location.hostname === "localhost";
    const saved = window.localStorage.getItem("mycaffe_pairing_origin");
    if (!isLoopback) {
      setShareOrigin(current);
      window.localStorage.setItem("mycaffe_pairing_origin", current);
    } else if (saved && !saved.includes("127.0.0.1") && !saved.includes("localhost")) {
      setShareOrigin(saved);
    } else {
      setShareOrigin(current);
    }
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const loadDevices = useCallback(async () => {
    try {
      const [devRes, setRes] = await Promise.all([
        authFetch<DevicesOverview>("/admin/devices"),
        authFetch<{ branches: Branch[] }>("/admin/settings"),
      ]);
      setData(devRes);
      setBranches(setRes.branches);
      if (setRes.branches.length > 0 && !branchId) {
        setBranchId(setRes.branches[0].id);
      }
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat daftar perangkat",
      });
    }
  }, [branchId]);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  async function handleGenerateCode(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await authFetch<PairingCodeView>(
        "/admin/devices/pairing-code",
        {
          method: "POST",
          body: JSON.stringify({
            device_name: deviceName,
            scope,
            branch_id: branchId || null,
          }),
        }
      );
      setLatestCode(created);
      setShareTarget(created.scope === "kds" ? "kds" : "pos");
      setDeviceName("");
      setNotice({
        type: "ok",
        text: `Kode Pairing "${created.code}" berhasil dibuat (berlaku 15 menit, 1× pakai).`,
      });
      await loadDevices();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal membuat kode pairing",
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleTogglePolicy() {
    if (!data) return;
    const nextVal = !data.device_lock_enabled;
    if (nextVal && data.devices.length === 0) {
      const proceed = window.confirm(
        "Belum ada perangkat terdaftar! Sebaiknya daftarkan minimal 1 perangkat Kasir/Dapur dulu sebelum mengaktifkan Kunci Perangkat. Tetap aktifkan sekarang?"
      );
      if (!proceed) return;
    }
    setTogglingPolicy(true);
    try {
      await authFetch("/admin/devices/policy", {
        method: "PATCH",
        body: JSON.stringify({ device_lock_enabled: nextVal }),
      });
      setNotice({
        type: "ok",
        text: nextVal
          ? "🔒 Kunci Perangkat AKTIF! Hanya PC/Tablet/HP terdaftar yang dapat membuka POS Kasir & Layar Dapur."
          : "🔓 Kunci Perangkat dinonaktifkan sementara.",
      });
      await loadDevices();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Hanya Owner yang dapat mengubah kebijakan ini",
      });
    } finally {
      setTogglingPolicy(false);
    }
  }

  async function handleRevokeDevice(dev: AdminDeviceView) {
    if (
      !window.confirm(
        `Cabut akses perangkat "${dev.name}"? Perangkat tersebut langsung terblokir dari POS & KDS.`
      )
    ) {
      return;
    }
    try {
      await authFetch(`/admin/devices/${dev.id}`, { method: "DELETE" });
      setNotice({
        type: "ok",
        text: `Akses perangkat "${dev.name}" berhasil dicabut!`,
      });
      await loadDevices();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal mencabut akses perangkat",
      });
    }
  }

  async function copyText(text: string, label: string) {
    if (typeof window === "undefined") return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        setNotice({ type: "ok", text: `${label} berhasil disalin ke clipboard!` });
        return;
      }
    } catch {
      // fallback below for HTTP LAN IP on mobile browsers
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setNotice({ type: "ok", text: `${label} berhasil disalin ke clipboard!` });
    } catch {
      setNotice({
        type: "err",
        text: "Browser menolak salin otomatis — silakan salin link secara manual.",
      });
    }
  }

  const effectiveOrigin = (
    shareOrigin.trim() ||
    (typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:3000")
  ).replace(/\/$/, "");

  const isOriginLoopback =
    effectiveOrigin.includes("127.0.0.1") || effectiveOrigin.includes("localhost");

  function getPairLink(c: PairingCodeView, target?: "pos" | "kds") {
    const route = target || (c.scope === "kds" ? "kds" : "pos");
    return `${effectiveOrigin}/${route}?pair=${c.code}`;
  }

  function buildShareMessage(c: PairingCodeView, target?: "pos" | "kds") {
    const route = target || (c.scope === "kds" ? "kds" : "pos");
    const link = getPairLink(c, route);
    const roleLabel = route === "kds" ? "Layar Dapur (KDS)" : "Kasir (POS)";
    return [
      `🔐 Aktivasi Perangkat Kafe — Pendopo Coffee`,
      `Perangkat: ${c.device_name} (${roleLabel})`,
      `Kode Pairing: ${c.code} (berlaku 15 menit, 1× pakai)`,
      ``,
      `Klik link berikut dari browser Tablet/HP untuk langsung aktif:`,
      link,
    ].join("\n");
  }

  function getWhatsAppUrl(c: PairingCodeView, target?: "pos" | "kds") {
    const text = buildShareMessage(c, target);
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  function getTelegramUrl(c: PairingCodeView, target?: "pos" | "kds") {
    const route = target || (c.scope === "kds" ? "kds" : "pos");
    const link = getPairLink(c, route);
    const roleLabel = route === "kds" ? "Layar Dapur (KDS)" : "Kasir (POS)";
    const text = `🔐 Aktivasi ${roleLabel} — ${c.device_name} | Kode: ${c.code} (berlaku 15 menit, 1× pakai). Klik link untuk aktif 1-klik:`;
    return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  }

  async function handleNativeShare(c: PairingCodeView, target?: "pos" | "kds") {
    const route = target || (c.scope === "kds" ? "kds" : "pos");
    const link = getPairLink(c, route);
    const text = buildShareMessage(c, route);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Aktivasi ${c.device_name}`,
          text,
          url: link,
        });
        return;
      } catch {
        // user cancelled or unsupported -> fallback to copy
      }
    }
    copyText(link, "Link Aktivasi");
  }

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Pendaftaran & Kunci Perangkat (Kasir & Dapur)"
      subtitle="Amankan POS Kasir & Layar Dapur KDS di VPS/Cloud meski IP Wi-Fi IndiHome/Biznet/4G berubah-ubah — hanya perangkat kafe terdaftar yang bisa masuk."
      headerRight={
        <button
          onClick={loadDevices}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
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
          {notice.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#86EFAC]" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#FEF5D4]" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[11px] uppercase tracking-wider text-[#FEF5D4]">
              {notice.type === "ok" ? "Berhasil" : "Perhatian"}
            </p>
            <p className="mt-0.5 leading-snug text-white">{notice.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-lg p-1 text-white/80 hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Master Lock Policy Card */}
      <div
        className={`mb-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 p-5 shadow-xs ${
          data?.device_lock_enabled
            ? "border-[#5D9668] bg-gradient-to-r from-[#1F3A2B] via-[#264D38] to-[#1F3A2B] text-white"
            : "border-[#F5DF98] bg-gradient-to-r from-[#FEF5D4] via-[#FDFCF6] to-[#E5F3E7] text-[#1F3A2B]"
        }`}
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              data?.device_lock_enabled
                ? "bg-[#5D9668] text-white"
                : "bg-[#EE6C4D] text-white"
            }`}
          >
            {data?.device_lock_enabled ? (
              <Lock className="h-6 w-6" />
            ) : (
              <Unlock className="h-6 w-6" />
            )}
          </div>
          <div>
            <span
              className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                data?.device_lock_enabled
                  ? "bg-[#86EFAC]/20 text-[#86EFAC]"
                  : "bg-[#EE6C4D]/15 text-[#EE6C4D]"
              }`}
            >
              Status Kunci Perangkat:{" "}
              {data?.device_lock_enabled ? "AKTIF (TERKUNCI)" : "NONAKTIF"}
            </span>
            <h2 className="font-display mt-1 text-lg font-extrabold">
              {data?.device_lock_enabled
                ? "Hanya Perangkat Kafe Terdaftar yang Dapat Membuka POS & Dapur!"
                : "Aktifkan Kunci Perangkat untuk Hosting Publik + IP Dinamis"}
            </h2>
            <p
              className={`mt-0.5 max-w-2xl text-xs ${
                data?.device_lock_enabled ? "text-[#B8DABF]" : "text-[#5C7265]"
              }`}
            >
              Perangkat yang sudah dipasangkan (PC, iPad, Tablet Android, atau HP Kasir) tetap bisa mengakses POS/KDS meski Wi-Fi kafe ganti IP atau pindah ke hotspot 4G — sementara orang luar langsung diblokir.
            </p>
          </div>
        </div>

        {isOwner && (
          <button
            disabled={togglingPolicy || !data}
            onClick={handleTogglePolicy}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-xs font-extrabold shadow-sm transition disabled:opacity-50 ${
              data?.device_lock_enabled
                ? "bg-[#FCE4E4] text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                : "bg-[#5D9668] text-white hover:bg-[#477A52]"
            }`}
          >
            {data?.device_lock_enabled ? (
              <>
                <Unlock className="h-4 w-4" />
                Matikan Kunci Perangkat
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" />
                Aktifkan Kunci Perangkat
              </>
            )}
          </button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT: Generate 1-Time Pairing Code */}
        <section className="space-y-5 lg:col-span-5">
          <form
            onSubmit={handleGenerateCode}
            className="rounded-2xl border-2 border-[#B8DABF] bg-white p-5 shadow-2xs space-y-3.5 text-xs"
          >
            <div className="flex items-center gap-2.5 border-b border-[#DCE7DD] pb-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E5F3E7] text-[#477A52]">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-extrabold">
                  Daftarkan Perangkat Baru
                </h3>
                <p className="text-[11px] text-[#5C7265]">
                  Buat kode 1× pakai (berlaku 15 menit) untuk PC, Tablet, atau HP
                </p>
              </div>
            </div>

            <label className="block font-bold">
              Nama Perangkat *
              <input
                required
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Mis. iPad Kasir Bar / Tablet Dapur Panas / HP Kasir 2"
                className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="font-bold">
                Izin Akses Layar
                <select
                  value={scope}
                  onChange={(e) =>
                    setScope(e.target.value as "pos" | "kds" | "both")
                  }
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-bold"
                >
                  <option value="pos">Khusus Kasir (POS)</option>
                  <option value="kds">Khusus Dapur (KDS)</option>
                  <option value="both">Kasir &amp; Dapur (Keduanya)</option>
                </select>
              </label>
              <label className="font-bold">
                Cabang
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-bold"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              disabled={creating}
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#EE6C4D] py-3 text-xs font-extrabold text-white shadow-xs hover:bg-[#DC5A3B] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {creating ? "Membuat Kode..." : "Buat Kode Pairing 1× Pakai"}
            </button>
          </form>

          {/* Latest Generated Pairing Code Box */}
          {latestCode && (
            <div className="rounded-2xl border-2 border-[#5D9668] bg-[#E5F3E7]/80 p-5 text-xs">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#2F855A]">
                Kode Aktivasi Siap Dipakai (Berlaku 15 Menit)
              </p>
              <p className="mt-0.5 font-bold text-[#1F3A2B]">
                Perangkat: {latestCode.device_name} (
                {latestCode.scope === "pos"
                  ? "Khusus POS"
                  : latestCode.scope === "kds"
                  ? "Khusus Dapur"
                  : "POS & Dapur"}
                )
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border-2 border-dashed border-[#5D9668] bg-white px-4 py-3">
                <span className="font-mono text-xl font-extrabold tracking-widest text-[#1F3A2B]">
                  {latestCode.code}
                </span>
                <button
                  type="button"
                  onClick={() => copyText(latestCode.code, "Kode Pairing")}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#5D9668] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#477A52]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Salin Kode
                </button>
              </div>

              {/* Alamat Server untuk Link (agar bisa diakses dari Tablet/HP lain via WA/Telegram) */}
              <div className="mt-3 rounded-xl border border-[#B8DABF] bg-white/85 p-3">
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#5C7265]">
                  Alamat Server untuk Link Pairing (IP Wi-Fi / Domain)
                  <input
                    type="text"
                    value={shareOrigin}
                    onChange={(e) => {
                      setShareOrigin(e.target.value);
                      if (typeof window !== "undefined") {
                        window.localStorage.setItem("mycaffe_pairing_origin", e.target.value);
                      }
                    }}
                    placeholder="http://192.168.100.225:3000"
                    className="mt-1 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#1F3A2B]"
                  />
                </label>
                {isOriginLoopback && (
                  <p className="mt-1.5 text-[10px] font-bold text-[#C2410C]">
                    ⚠️ Link saat ini masih memakai localhost/127.0.0.1. Ganti ke IP Wi-Fi PC server (mis. http://192.168.100.225:3000) atau domain hosting agar link bisa dibuka dari Tablet/HP lain!
                  </p>
                )}
              </div>

              {/* Pilih target halaman jika scope = both */}
              {latestCode.scope === "both" && (
                <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-white/80 p-1">
                  <button
                    type="button"
                    onClick={() => setShareTarget("pos")}
                    className={`rounded-lg py-1.5 text-[11px] font-extrabold transition ${
                      shareTarget === "pos"
                        ? "bg-[#5D9668] text-white"
                        : "text-[#5C7265] hover:text-[#1F3A2B]"
                    }`}
                  >
                    Link Kasir (POS)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareTarget("kds")}
                    className={`rounded-lg py-1.5 text-[11px] font-extrabold transition ${
                      shareTarget === "kds"
                        ? "bg-[#5D9668] text-white"
                        : "text-[#5C7265] hover:text-[#1F3A2B]"
                    }`}
                  >
                    Link Dapur (KDS)
                  </button>
                </div>
              )}

              {/* Preview Link 1-Klik */}
              <div className="mt-2.5 truncate rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-mono text-[10px] font-bold text-[#5C7265]">
                {getPairLink(
                  latestCode,
                  latestCode.scope === "both" ? shareTarget : undefined
                )}
              </div>

              {/* Tombol Aksi Kirim Link: Salin, WhatsApp, Telegram, Share HP */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      getPairLink(
                        latestCode,
                        latestCode.scope === "both" ? shareTarget : undefined
                      ),
                      "Link Aktivasi 1-Klik"
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#5D9668] bg-white px-3 py-2.5 text-[11px] font-extrabold text-[#1F3A2B] transition hover:bg-[#FDFCF6]"
                >
                  <Link2 className="h-3.5 w-3.5 text-[#5D9668]" />
                  Salin Link
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleNativeShare(
                      latestCode,
                      latestCode.scope === "both" ? shareTarget : undefined
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#B8DABF] bg-white px-3 py-2.5 text-[11px] font-extrabold text-[#1F3A2B] transition hover:bg-[#FDFCF6]"
                >
                  <Share2 className="h-3.5 w-3.5 text-[#EE6C4D]" />
                  Bagikan (HP)
                </button>

                <a
                  href={getWhatsAppUrl(
                    latestCode,
                    latestCode.scope === "both" ? shareTarget : undefined
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2.5 text-[11px] font-extrabold text-white shadow-xs transition hover:brightness-95"
                >
                  <MessageCircle className="h-4 w-4" />
                  Kirim via WhatsApp
                </a>

                <a
                  href={getTelegramUrl(
                    latestCode,
                    latestCode.scope === "both" ? shareTarget : undefined
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#229ED9] px-3 py-2.5 text-[11px] font-extrabold text-white shadow-xs transition hover:brightness-95"
                >
                  <Send className="h-3.5 w-3.5" />
                  Kirim via Telegram
                </a>
              </div>

              <p className="mt-2.5 text-[11px] text-[#5C7265]">
                Klik <strong>Kirim via WhatsApp / Telegram</strong> dari HP untuk langsung membuka aplikasi, pilih kontak staf/tablet, lalu link aktivasi otomatis terisi siap kirim!
              </p>
            </div>
          )}

          {/* Active Unused Codes */}
          {data && data.active_pairing_codes.length > 0 && (
            <div className="rounded-2xl border border-[#DCE7DD] bg-white p-4 text-xs">
              <p className="font-display text-sm font-extrabold">
                Kode Pairing Menunggu Aktivasi ({data.active_pairing_codes.length})
              </p>
              <div className="mt-2.5 space-y-2.5">
                {data.active_pairing_codes.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono font-extrabold text-[#1F3A2B]">{c.code}</p>
                        <p className="text-[10px] text-[#5C7265]">
                          {c.device_name} • {c.scope.toUpperCase()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(getPairLink(c), "Link Pairing")}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#E5F3E7] px-2.5 py-1.5 text-[10px] font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]"
                      >
                        <Link2 className="h-3 w-3" />
                        Salin Link
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <a
                        href={getWhatsAppUrl(c)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#25D366] px-2.5 py-1.5 text-[10px] font-extrabold text-white hover:brightness-95"
                      >
                        <MessageCircle className="h-3 w-3" />
                        WhatsApp
                      </a>
                      <a
                        href={getTelegramUrl(c)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#229ED9] px-2.5 py-1.5 text-[10px] font-extrabold text-white hover:brightness-95"
                      >
                        <Send className="h-3 w-3" />
                        Telegram
                      </a>
                      <button
                        type="button"
                        onClick={() => copyText(c.code, "Kode Pairing")}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#DCE7DD] bg-white px-2.5 py-1.5 text-[10px] font-extrabold text-[#5C7265] hover:text-[#1F3A2B]"
                      >
                        <Copy className="h-3 w-3" />
                        Kode
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* RIGHT: Registered Devices List */}
        <section className="rounded-2xl border-2 border-[#B7D5F0] bg-white p-5 shadow-2xs lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E3F0FB] text-[#1D4ED8]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-extrabold">
                  Perangkat Terdaftar ({data?.devices.length || 0})
                </h3>
                <p className="text-xs text-[#5C7265]">
                  Cabut akses kapan saja jika tablet/HP hilang, rusak, atau diganti
                </p>
              </div>
            </div>
          </div>

          {!data || data.devices.length === 0 ? (
            <div className="my-8 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#DCE7DD] bg-[#FDFCF6] p-8 text-center">
              <div className="flex gap-2 text-[#5D9668]">
                <Tablet className="h-8 w-8" />
                <Smartphone className="h-8 w-8" />
              </div>
              <p className="font-display mt-3 text-base font-extrabold">
                Belum Ada Perangkat Terdaftar
              </p>
              <p className="mt-1 max-w-sm text-xs text-[#5C7265]">
                Buat kode pairing di panel kiri, lalu buka link aktivasinya pada PC/Tablet Kasir dan Layar Dapur Anda. Setelah terdaftar, aktifkan <strong>Kunci Perangkat</strong> di atas!
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {data.devices.map((dev) => (
                <div
                  key={dev.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-[#1F3A2B]">
                        {dev.name}
                      </span>
                      <span className="rounded-full bg-[#5D9668] px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
                        {dev.scope === "pos"
                          ? "Kasir POS"
                          : dev.scope === "kds"
                          ? "Dapur KDS"
                          : "POS + KDS"}
                      </span>
                      {dev.branch_name && (
                        <span className="rounded-full bg-[#E5F3E7] px-2 py-0.5 text-[10px] font-bold text-[#2F855A]">
                          {dev.branch_name}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-[11px] text-[#5C7265]">
                      Browser: {dev.device_fingerprint}
                    </p>
                    <p className="mt-0.5 text-[10px] text-[#5C7265]">
                      Didaftarkan oleh <strong>{dev.created_by}</strong> • Aktif terakhir:{" "}
                      {new Date(dev.last_seen_at).toLocaleString("id-ID")}
                    </p>
                  </div>

                  <button
                    onClick={() => handleRevokeDevice(dev)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#FCE4E4] px-3.5 py-2 text-xs font-extrabold text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Cabut Akses
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
