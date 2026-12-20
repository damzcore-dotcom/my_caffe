"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  CreditCard,
  Film,
  GitBranch,
  KeyRound,
  Lock,
  Monitor,
  Palette,
  PencilRuler,
  Plus,
  ShieldCheck,
  Store,
  Tag,
  Trash2,
  Upload,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from "lucide-react";
import { authFetch, formatRp, getApiBase } from "@/lib/api";
import { getStoredSession } from "@/lib/auth";
import { applyCafeBrand, DEFAULT_ENABLED_MODULES } from "@/lib/brand";
import { applyCafeTheme, CAFE_THEMES, type CafeThemeId } from "@/lib/themes";
import type {
  Branch,
  DisplayVideoItem,
  EnabledModules,
  Promo,
  Tenant,
} from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";
import { CafeBrandLogo } from "@/components/CafeBrandLogo";

interface PaymentGatewaySettings {
  provider: string;
  merchant_id: string;
  api_key_masked: string;
  environment: string;
  merchant_tier: "micro" | "small_medium_large";
  qris_enabled: boolean;
  cash_enabled: boolean;
}

interface NetworkSecurityConfig {
  tenant_id: string;
  local_only_pos_kds: boolean;
  block_dashboard_from_public: boolean;
  allowed_staff_ips: string[];
}

export default function AdminSettingsPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Pengaturan Sistem & Payment Gateway"
    >
      {(session, logout) => (
        <AdminSettingsContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function AdminSettingsContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [multiBranchEnabled, setMultiBranchEnabled] = useState<boolean>(true);
  const [primaryBranchId, setPrimaryBranchId] = useState<string>("");
  const [savingBranchMode, setSavingBranchMode] = useState<boolean>(false);
  const [pg, setPg] = useState<PaymentGatewaySettings | null>(null);
  const [newApiKey, setNewApiKey] = useState("");
  const [branches, setBranches] = useState<Branch[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [savingPg, setSavingPg] = useState(false);
  const [savingBranch, setSavingBranch] = useState(false);
  const [savingPromo, setSavingPromo] = useState(false);
  const [savingSecurity, setSavingSecurity] = useState(false);
  const [savingNetSec, setSavingNetSec] = useState(false);
  const [savingAppearance, setSavingAppearance] = useState(false);
  const [cafeName, setCafeName] = useState("Pendopo Coffee");
  const [cafeTagline, setCafeTagline] = useState("");
  const [cafeLogoUrl, setCafeLogoUrl] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [enabledModules, setEnabledModules] = useState<EnabledModules>(
    DEFAULT_ENABLED_MODULES
  );
  const [savingModules, setSavingModules] = useState(false);
  const [selectedTheme, setSelectedTheme] = useState<CafeThemeId>("vibrant_matcha");
  const [displaySeconds, setDisplaySeconds] = useState<number>(6);
  const [displayPerPage, setDisplayPerPage] = useState<4 | 6>(6);
  const [displayMode, setDisplayMode] = useState<
    "menu_only" | "video_and_menu" | "video_fullscreen"
  >("menu_only");
  const [displayVideoMuted, setDisplayVideoMuted] = useState<boolean>(true);
  const [displayVideos, setDisplayVideos] = useState<DisplayVideoItem[]>([]);
  const [uploadingVideo, setUploadingVideo] = useState<boolean>(false);
  const [newVidTitle, setNewVidTitle] = useState("");
  const [newVidSubtitle, setNewVidSubtitle] = useState("");
  const [newVidUrl, setNewVidUrl] = useState("");
  const [newVidPrice, setNewVidPrice] = useState("");
  const [newVidBadge, setNewVidBadge] = useState("VIDEO PRODUK");
  const [localOnlyPosKds, setLocalOnlyPosKds] = useState(true);
  const [blockDashboardPublic, setBlockDashboardPublic] = useState(false);
  const [allowedIpsText, setAllowedIpsText] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newPin, setNewPin] = useState("");
  const [savedSection, setSavedSection] = useState<
    "branchMode" | "pg" | "branch" | "promo" | "security" | "netsec" | "appearance" | null
  >(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (!savedSection) return;
    const t = setTimeout(() => setSavedSection(null), 2600);
    return () => clearTimeout(t);
  }, [savedSection]);

  // Selected branch settings editor
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [pbjtPct, setPbjtPct] = useState(10);
  const [servicePct, setServicePct] = useState(5);
  const [pbjtBorneBy, setPbjtBorneBy] = useState<"customer" | "cafe">("customer");
  const [serviceBorneBy, setServiceBorneBy] = useState<"customer" | "cafe">("customer");
  const [openingHours, setOpeningHours] = useState("07:00 - 22:00");
  const [lateMins, setLateMins] = useState(15);
  const [dpPolicy, setDpPolicy] = useState("");
  const [branchOpen, setBranchOpen] = useState(true);

  // New promo form
  const [promoCode, setPromoCode] = useState("");
  const [promoName, setPromoName] = useState("");
  const [promoType, setPromoType] = useState<"percent" | "fixed" | "bogo">("percent");
  const [promoValue, setPromoValue] = useState(10);
  const [promoMinSpend, setPromoMinSpend] = useState(50000);

  const loadSettings = useCallback(async () => {
    try {
      const [setRes, promoRes] = await Promise.all([
        authFetch<{
          tenant: Tenant;
          payment_gateway: PaymentGatewaySettings;
          branches: Branch[];
          network_security?: NetworkSecurityConfig;
        }>("/admin/settings"),
        authFetch<Promo[]>("/admin/promos"),
      ]);
      setTenant(setRes.tenant);
      setCafeName(setRes.tenant.name || "Pendopo Coffee");
      setCafeTagline(setRes.tenant.tagline || "");
      setCafeLogoUrl(setRes.tenant.logo_url || "");
      if (setRes.tenant.enabled_modules) {
        setEnabledModules({
          ...DEFAULT_ENABLED_MODULES,
          ...setRes.tenant.enabled_modules,
        });
      }
      setMultiBranchEnabled(setRes.tenant.multi_branch_enabled ?? true);
      if (setRes.tenant.theme_id) {
        setSelectedTheme(setRes.tenant.theme_id as CafeThemeId);
      }
      if (setRes.tenant.display_slide_seconds) {
        setDisplaySeconds(setRes.tenant.display_slide_seconds);
      }
      if (setRes.tenant.display_items_per_page) {
        setDisplayPerPage(setRes.tenant.display_items_per_page <= 4 ? 4 : 6);
      }
      if (setRes.tenant.display_mode) {
        setDisplayMode(setRes.tenant.display_mode);
      }
      if (typeof setRes.tenant.display_video_muted === "boolean") {
        setDisplayVideoMuted(setRes.tenant.display_video_muted);
      }
      if (Array.isArray(setRes.tenant.display_videos)) {
        setDisplayVideos(setRes.tenant.display_videos);
      }
      setPrimaryBranchId(
        setRes.tenant.primary_branch_id || setRes.branches[0]?.id || ""
      );
      setPg(setRes.payment_gateway);
      setBranches(setRes.branches);
      if (setRes.network_security) {
        setLocalOnlyPosKds(setRes.network_security.local_only_pos_kds);
        setBlockDashboardPublic(setRes.network_security.block_dashboard_from_public);
        setAllowedIpsText(setRes.network_security.allowed_staff_ips.join("\n"));
      }
      setPromos(promoRes);

      if (setRes.branches.length > 0 && !selectedBranchId) {
        const b =
          setRes.branches.find((x) => x.id === setRes.tenant.primary_branch_id) ||
          setRes.branches[0];
        setSelectedBranchId(b.id);
        setPbjtPct(b.pbjt_rate_bps / 100);
        setServicePct(b.service_charge_bps / 100);
        setPbjtBorneBy(b.pbjt_borne_by === "cafe" ? "cafe" : "customer");
        setServiceBorneBy(b.service_borne_by === "cafe" ? "cafe" : "customer");
        setOpeningHours(b.opening_hours);
        setLateMins(b.late_policy_minutes);
        setDpPolicy(b.dp_refund_policy);
        setBranchOpen(b.is_open);
      }
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat pengaturan",
      });
    }
  }, [selectedBranchId]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  function handleSelectBranch(id: string) {
    setSelectedBranchId(id);
    const b = branches.find((x) => x.id === id);
    if (b) {
      setPbjtPct(b.pbjt_rate_bps / 100);
      setServicePct(b.service_charge_bps / 100);
      setPbjtBorneBy(b.pbjt_borne_by === "cafe" ? "cafe" : "customer");
      setServiceBorneBy(b.service_borne_by === "cafe" ? "cafe" : "customer");
      setOpeningHours(b.opening_hours);
      setLateMins(b.late_policy_minutes);
      setDpPolicy(b.dp_refund_policy);
      setBranchOpen(b.is_open);
    }
  }

  async function saveBranchMode(e: React.FormEvent) {
    e.preventDefault();
    setSavingBranchMode(true);
    try {
      const updated = await authFetch<Tenant>("/admin/settings/branch-mode", {
        method: "PATCH",
        body: JSON.stringify({
          multi_branch_enabled: multiBranchEnabled,
          primary_branch_id: primaryBranchId || branches[0]?.id || null,
        }),
      });
      setTenant(updated);
      if (!updated.multi_branch_enabled && updated.primary_branch_id) {
        handleSelectBranch(updated.primary_branch_id);
      }
      setSavedSection("branchMode");
      setNotice({
        type: "ok",
        text: updated.multi_branch_enabled
          ? "✅ Mode Multi-Cabang diaktifkan! Pilihan seluruh cabang kini tampil di website & booking."
          : "✅ Mode 1 Cabang (Single Outlet) diaktifkan! Dropdown multi-cabang disembunyikan dari website & booking.",
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menyimpan mode cabang",
      });
    } finally {
      setSavingBranchMode(false);
    }
  }

  async function savePaymentGateway(e: React.FormEvent) {
    e.preventDefault();
    if (!pg) return;
    setSavingPg(true);
    try {
      const updated = await authFetch<PaymentGatewaySettings>(
        "/admin/settings/payment-gateway",
        {
          method: "PATCH",
          body: JSON.stringify({
            provider: pg.provider,
            merchant_id: pg.merchant_id,
            api_key: newApiKey.trim() || null,
            environment: pg.environment,
            merchant_tier: pg.merchant_tier,
            qris_enabled: pg.qris_enabled,
            cash_enabled: pg.cash_enabled,
          }),
        }
      );
      setPg(updated);
      setNewApiKey("");
      setSavedSection("pg");
      setNotice({
        type: "ok",
        text: `Pengaturan Payment Gateway (${updated.provider.toUpperCase()} • ${updated.environment}) berhasil disimpan!`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Hanya Owner yang dapat mengubah Payment Gateway",
      });
    } finally {
      setSavingPg(false);
    }
  }

  async function saveBranchSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBranchId) return;
    setSavingBranch(true);
    try {
      await authFetch(`/admin/branches/${selectedBranchId}/settings`, {
        method: "PATCH",
        body: JSON.stringify({
          opening_hours: openingHours,
          pbjt_rate_bps: Math.round(pbjtPct * 100),
          service_charge_bps: Math.round(servicePct * 100),
          pbjt_borne_by: pbjtBorneBy,
          service_borne_by: serviceBorneBy,
          late_policy_minutes: Number(lateMins),
          dp_refund_policy: dpPolicy,
          is_open: branchOpen,
        }),
      });
      setSavedSection("branch");
      setNotice({
        type: "ok",
        text: "Pengaturan pajak PBJT, Service Charge, & kebijakan cabang berhasil disimpan!",
      });
      await loadSettings();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menyimpan pengaturan cabang",
      });
    } finally {
      setSavingBranch(false);
    }
  }

  async function handleCreatePromo(e: React.FormEvent) {
    e.preventDefault();
    setSavingPromo(true);
    try {
      await authFetch("/admin/promos", {
        method: "POST",
        body: JSON.stringify({
          code: promoCode,
          name: promoName,
          promo_type: promoType,
          discount_value: Number(promoValue),
          min_spend: Number(promoMinSpend),
          quota_total: 200,
        }),
      });
      setPromoCode("");
      setPromoName("");
      setSavedSection("promo");
      setNotice({ type: "ok", text: "Promo baru berhasil diaktifkan!" });
      await loadSettings();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal membuat promo",
      });
    } finally {
      setSavingPromo(false);
    }
  }

  async function handleTogglePromo(id: string) {
    try {
      await authFetch(`/admin/promos/${id}/toggle`, { method: "PATCH" });
      setNotice({ type: "ok", text: "Status promo berhasil diperbarui!" });
      await loadSettings();
    } catch {
      setNotice({ type: "err", text: "Gagal mengubah status promo" });
    }
  }

  async function handleChangeCredentials(e: React.FormEvent) {
    e.preventDefault();
    if (!newPassword.trim() && !newPin.trim()) {
      setNotice({
        type: "err",
        text: "Isi kata sandi baru atau PIN baru terlebih dahulu.",
      });
      return;
    }
    setSavingSecurity(true);
    try {
      const res = await authFetch<{ message: string }>("/auth/change-credentials", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword.trim() || null,
          new_pin: newPin.trim() || null,
        }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setNewPin("");
      setSavedSection("security");
      setNotice({ type: "ok", text: `🔐 ${res.message}` });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal memperbarui kredensial",
      });
    } finally {
      setSavingSecurity(false);
    }
  }

  async function saveNetworkSecurity(e: React.FormEvent) {
    e.preventDefault();
    setSavingNetSec(true);
    try {
      const ips = allowedIpsText
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await authFetch<NetworkSecurityConfig>(
        "/admin/settings/network-security",
        {
          method: "PATCH",
          body: JSON.stringify({
            local_only_pos_kds: localOnlyPosKds,
            block_dashboard_from_public: blockDashboardPublic,
            allowed_staff_ips: ips,
          }),
        }
      );
      setLocalOnlyPosKds(updated.local_only_pos_kds);
      setBlockDashboardPublic(updated.block_dashboard_from_public);
      setAllowedIpsText(updated.allowed_staff_ips.join("\n"));
      setSavedSection("netsec");
      setNotice({
        type: "ok",
        text: updated.local_only_pos_kds
          ? "🔒 Kunci Jaringan Lokal POS & KDS AKTIF! Akses dari internet publik ke Kasir/Dapur otomatis ditolak."
          : "Pengaturan keamanan jaringan berhasil diperbarui.",
      });
    } catch (err) {
      setNotice({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Hanya Owner yang dapat mengubah kunci jaringan lokal",
      });
    } finally {
      setSavingNetSec(false);
    }
  }

  async function handleUploadProductVideo(file: File) {
    if (file.size > 60 * 1024 * 1024) {
      setNotice({
        type: "err",
        text: "Ukuran video terlalu besar! Maksimal 60 MB (.mp4 atau .webm).",
      });
      return;
    }
    setUploadingVideo(true);
    try {
      const sess = getStoredSession();
      const res = await fetch(`${getApiBase()}/admin/upload-video`, {
        method: "POST",
        headers: {
          "Content-Type": file.type || "video/mp4",
          ...(sess?.access_token
            ? { Authorization: `Bearer ${sess.access_token}` }
            : {}),
        },
        body: file,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(errJson?.error?.message || `Gagal upload video (HTTP ${res.status})`);
      }
      const uploaded = (await res.json()) as { url: string; filename: string };
      setNewVidUrl(uploaded.url);
      if (!newVidTitle.trim()) {
        setNewVidTitle(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
      }
      setNotice({
        type: "ok",
        text: `🎬 Video "${file.name}" berhasil diunggah! Klik "+ Tambah ke Playlist" lalu "Simpan Tema & Video".`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal mengunggah video",
      });
    } finally {
      setUploadingVideo(false);
    }
  }

  function handleAddVideoToPlaylist() {
    if (!newVidUrl.trim()) {
      setNotice({
        type: "err",
        text: "Unggah file video (.mp4/.webm) atau tempel URL video terlebih dahulu.",
      });
      return;
    }
    const item: DisplayVideoItem = {
      id: `vid-${Date.now()}`,
      title: newVidTitle.trim() || "Video Produk Spesial",
      subtitle: newVidSubtitle.trim() || "Racikan segar barista kami hari ini",
      video_url: newVidUrl.trim(),
      price_label: newVidPrice.trim(),
      badge_text: newVidBadge.trim() || "VIDEO PRODUK",
      is_active: true,
    };
    setDisplayVideos((prev) => [...prev, item]);
    if (displayMode === "menu_only") {
      setDisplayMode("video_and_menu");
    }
    setNewVidTitle("");
    setNewVidSubtitle("");
    setNewVidUrl("");
    setNewVidPrice("");
    setNotice({
      type: "ok",
      text: `Video "${item.title}" ditambahkan ke playlist! Klik "Simpan Tema & Display" agar langsung tayang di TV.`,
    });
  }

  async function handleUploadCafeLogo(file: File) {
    if (file.size > 8 * 1024 * 1024) {
      setNotice({ type: "err", text: "Ukuran file logo maksimal 8 MB (PNG/JPG/WebP)." });
      return;
    }
    setUploadingLogo(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Gagal membaca file logo"));
        reader.readAsDataURL(file);
      });
      const res = await authFetch<{ url: string }>("/admin/upload-image", {
        method: "POST",
        body: JSON.stringify({ filename: file.name, data_base64: dataUrl }),
      });
      setCafeLogoUrl(res.url);
      applyCafeBrand({ name: cafeName, tagline: cafeTagline, logo_url: res.url });
      setNotice({
        type: "ok",
        text: "Logo kafe berhasil diunggah! Klik tombol 'Simpan Identitas, Tema & Display' agar tersimpan permanen di seluruh CMS & laporan.",
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal mengunggah logo kafe",
      });
    } finally {
      setUploadingLogo(false);
    }
  }

  async function saveModulesConfig(nextModules?: EnabledModules) {
    const payload = nextModules || enabledModules;
    setSavingModules(true);
    try {
      const updated = await authFetch<Tenant>("/admin/settings/modules", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setTenant(updated);
      const resolved = {
        ...DEFAULT_ENABLED_MODULES,
        ...(updated.enabled_modules || payload),
      };
      setEnabledModules(resolved);
      applyCafeBrand({
        name: updated.name,
        tagline: updated.tagline,
        logo_url: updated.logo_url || "",
        modules: resolved,
      });
      setNotice({
        type: "ok",
        text: "Konfigurasi Modul CMS berhasil disimpan! Menu sidebar & tampilan Landing Page langsung menyesuaikan.",
      });
    } catch (err) {
      setNotice({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Hanya Owner yang dapat mengubah modul aktif CMS",
      });
    } finally {
      setSavingModules(false);
    }
  }

  async function saveAppearanceSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingAppearance(true);
    try {
      const updated = await authFetch<Tenant>("/admin/settings/appearance", {
        method: "PATCH",
        body: JSON.stringify({
          name: cafeName.trim(),
          tagline: cafeTagline.trim(),
          logo_url: cafeLogoUrl.trim(),
          theme_id: selectedTheme,
          display_slide_seconds: Number(displaySeconds) || 6,
          display_items_per_page: displayPerPage,
          display_mode: displayMode,
          display_video_muted: displayVideoMuted,
          display_videos: displayVideos,
        }),
      });
      setTenant(updated);
      applyCafeBrand({
        name: updated.name,
        tagline: updated.tagline,
        logo_url: updated.logo_url || "",
      });
      const applied = applyCafeTheme(updated.theme_id);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("mycaffe:theme-changed", { detail: applied }));
      }
      const themeName =
        CAFE_THEMES.find((t) => t.id === applied)?.name || applied;
      setSavedSection("appearance");
      setNotice({
        type: "ok",
        text: `✨ Identitas "${updated.name}"${
          updated.logo_url ? " + Logo Kafe" : ""
        }, Tema "${themeName}" & Display TV tersimpan & langsung aktif di seluruh CMS & Laporan PDF!`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan tema & pengaturan Display TV",
      });
    } finally {
      setSavingAppearance(false);
    }
  }

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Pengaturan Sistem, Payment Gateway & Promo"
      subtitle="Konfigurasi merchant QRIS (Midtrans/Xendit/DOKU), aturan pajak PBJT & Service Charge per cabang, dan mesin promo."
    >
      {/* Floating Fixed Toast — Always visible regardless of scroll position */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-2xl border-2 px-4 py-3.5 text-xs font-extrabold shadow-2xl transition ${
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
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FEF5D4]">
              {notice.type === "ok" ? "Tersimpan" : "Gagal Menyimpan"}
            </p>
            <p className="mt-0.5 leading-snug text-white">{notice.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 0. Global 5-Theme Switcher + Counter TV Display Settings */}
      <form
        onSubmit={saveAppearanceSettings}
        className="mb-6 rounded-2xl border-2 border-[#B8DABF] bg-white p-5 shadow-2xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE7DD] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E5F3E7] text-[#477A52]">
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold">
                Identitas Logo Kafe, Tema Sistem (5 Pilihan) &amp; Display TV
              </h2>
              <p className="text-xs text-[#5C7265]">
                Atur Nama, Logo presisi, dan Tema kafe — otomatis tampil seragam di Website, Sidebar CMS, POS, KDS, Display TV, Portal Absen, Struk, Slip Gaji &amp; Laporan PDF!
              </p>
            </div>
          </div>
          <Link
            href="/display"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]"
          >
            <Monitor className="h-3.5 w-3.5 text-[#477A52]" />
            Buka Layar Display TV
          </Link>
        </div>

        {/* Cafe Name, Tagline & Precision Logo Uploader */}
        <div className="mt-4 grid gap-4 rounded-2xl border-2 border-[#DCE7DD] bg-[#FDFCF6] p-4 lg:grid-cols-12">
          <div className="space-y-3 text-xs lg:col-span-7">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block font-bold">
                Nama Kafe Resmi
                <input
                  type="text"
                  required
                  value={cafeName}
                  onChange={(e) => setCafeName(e.target.value)}
                  placeholder="Contoh: Pendopo Coffee"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-extrabold text-[#1F3A2B]"
                />
              </label>
              <label className="block font-bold">
                Tagline / Subtitle Kafe
                <input
                  type="text"
                  value={cafeTagline}
                  onChange={(e) => setCafeTagline(e.target.value)}
                  placeholder="#TimelessCoffee • Purwakarta"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-semibold text-[#1F3A2B]"
                />
              </label>
            </div>

            <div>
              <label className="block font-bold">
                Logo Kafe (Rekomendasi PNG Transparan / Rasio 1:1)
                <input
                  type="text"
                  value={cafeLogoUrl}
                  onChange={(e) => setCafeLogoUrl(e.target.value)}
                  placeholder="https://... atau klik Upload Logo di bawah"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-mono text-[11px]"
                />
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#5D9668] px-3.5 py-2 text-[11px] font-extrabold text-white shadow-2xs transition hover:bg-[#477A52]">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingLogo ? "Mengunggah Logo..." : "Upload File Logo (PNG/JPG/WebP)"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={uploadingLogo}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadCafeLogo(f);
                      e.target.value = "";
                    }}
                  />
                </label>
                {cafeLogoUrl && (
                  <button
                    type="button"
                    onClick={() => setCafeLogoUrl("")}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] px-3 py-2 text-[11px] font-extrabold text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Logo
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 3-Surface Live Precision Preview */}
          <div className="space-y-2.5 lg:col-span-5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#477A52]">
              Preview Presisi Logo di Seluruh CMS &amp; Laporan
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-2.5 rounded-xl border border-[#DCE7DD] bg-white p-2.5">
                <CafeBrandLogo logoUrl={cafeLogoUrl} cafeName={cafeName} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-[#1F3A2B]">
                    {cafeName || "Nama Kafe"}
                  </p>
                  <p className="truncate text-[9px] font-semibold text-[#5C7265]">
                    Website &amp; Sidebar
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-[#2F5740] bg-[#1F3A2B] p-2.5 text-white">
                <CafeBrandLogo logoUrl={cafeLogoUrl} cafeName={cafeName} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-white">
                    {cafeName || "Nama Kafe"}
                  </p>
                  <p className="truncate text-[9px] font-semibold text-[#B8DABF]">
                    KDS &amp; Display TV
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2.5 rounded-xl border border-[#DCE7DD] bg-white px-3 py-2">
              <div className="flex items-center gap-2.5">
                <CafeBrandLogo logoUrl={cafeLogoUrl} cafeName={cafeName} size="sm" />
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#1F3A2B]">
                    Kop Laporan Keuangan &amp; Slip Gaji PDF
                  </p>
                  <p className="text-[9px] text-[#5C7265]">
                    Proporsi terkunci (object-contain) — tidak pernah gepeng atau terpotong
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 5 Visual Theme Cards */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {CAFE_THEMES.map((theme, idx) => {
            const active = selectedTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => {
                  setSelectedTheme(theme.id);
                  applyCafeTheme(theme.id);
                }}
                className={`group flex flex-col overflow-hidden rounded-2xl border-2 text-left transition ${
                  active
                    ? "border-[#EE6C4D] ring-2 ring-[#EE6C4D]/25 shadow-md"
                    : "border-[#DCE7DD] hover:border-[#5D9668]"
                }`}
              >
                {/* Authentic Mini UI Preview Strip */}
                <div
                  className="relative flex h-24 w-full flex-col justify-between p-3"
                  style={{
                    backgroundColor: theme.swatches.canvas,
                    color: theme.swatches.text,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="rounded-full px-2 py-0.5 text-[9px] font-extrabold"
                      style={{
                        backgroundColor: theme.swatches.primary,
                        color: "#FFFFFF",
                      }}
                    >
                      #{idx + 1}
                    </span>
                    <div className="flex gap-1">
                      <span
                        className="h-3 w-3 rounded-full border border-black/15"
                        style={{ backgroundColor: theme.swatches.primary }}
                      />
                      <span
                        className="h-3 w-3 rounded-full border border-black/15"
                        style={{ backgroundColor: theme.swatches.accent }}
                      />
                    </div>
                  </div>
                  <div>
                    <p
                      className="text-sm font-extrabold leading-tight"
                      style={{
                        fontFamily:
                          theme.fontStyle === "serif"
                            ? '"Playfair Display", Georgia, serif'
                            : '"Plus Jakarta Sans", system-ui, sans-serif',
                      }}
                    >
                      Aa Coffee
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span
                        className="inline-block rounded-md px-2 py-0.5 text-[8px] font-extrabold text-white"
                        style={{ backgroundColor: theme.swatches.accent }}
                      >
                        Booking
                      </span>
                      <span
                        className="inline-block h-3 w-8 rounded-md border"
                        style={{
                          backgroundColor: theme.swatches.card,
                          borderColor: theme.isDark ? "#3A312A" : "#DDD6CC",
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Theme Info Footer */}
                <div className="flex flex-1 flex-col justify-between bg-white p-3">
                  <div>
                    <p className="text-xs font-extrabold leading-snug text-[#1F3A2B]">
                      {theme.name}
                    </p>
                    <p className="mt-0.5 text-[10px] font-semibold text-[#5C7265]">
                      {theme.tagline}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px] font-extrabold">
                    <span className={active ? "text-[#EE6C4D]" : "text-[#5C7265]"}>
                      {active ? "✓ Dipilih" : "Klik Preview"}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Counter Display TV Timing & Density Settings (moved out of live TV screen!) */}
        <div className="mt-5 grid gap-4 rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-4 text-xs lg:grid-cols-12">
          <div className="lg:col-span-6">
            <p className="font-extrabold text-[#1F3A2B]">
              ⏱️ Kecepatan Pergantian Slide Display Menu TV (Detik)
            </p>
            <p className="mt-0.5 text-[11px] text-[#5C7265]">
              Atur berapa detik setiap sorotan menu &amp; halaman daftar harga berganti otomatis di layar TV kasir/bar.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {[4, 6, 8, 10, 15].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setDisplaySeconds(sec)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                    displaySeconds === sec
                      ? "bg-[#5D9668] text-white shadow-xs"
                      : "border border-[#DCE7DD] bg-white text-[#1F3A2B] hover:bg-[#E5F3E7]"
                  }`}
                >
                  {sec} dtk
                </button>
              ))}
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE7DD] bg-white px-2.5 py-1">
                <span className="text-[11px] text-[#5C7265]">Custom:</span>
                <input
                  type="number"
                  min={3}
                  max={30}
                  value={displaySeconds}
                  onChange={(e) => setDisplaySeconds(Number(e.target.value))}
                  className="tabular-nums w-12 bg-transparent text-center font-extrabold focus:outline-none"
                />
                <span className="text-[11px] text-[#5C7265]">dtk</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4">
            <p className="font-extrabold text-[#1F3A2B]">
              📺 Jumlah Menu per Slide Display TV
            </p>
            <p className="mt-0.5 text-[11px] text-[#5C7265]">
              Seluruh menu otomatis terbagi rapi tanpa terpotong &amp; tanpa scrollbar.
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {[
                { count: 4 as const, label: "4 Menu (Besar 2×2)" },
                { count: 6 as const, label: "6 Menu (Ringkas 2×3)" },
              ].map((opt) => (
                <button
                  key={opt.count}
                  type="button"
                  onClick={() => setDisplayPerPage(opt.count)}
                  className={`rounded-xl border-2 px-2.5 py-2 text-[11px] font-extrabold transition ${
                    displayPerPage === opt.count
                      ? "border-[#5D9668] bg-[#5D9668] text-white"
                      : "border-[#DCE7DD] bg-white text-[#1F3A2B]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-end lg:col-span-2">
            <button
              type="submit"
              disabled={savingAppearance}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-3 text-xs font-extrabold text-white shadow-sm transition disabled:opacity-50 ${
                savedSection === "appearance"
                  ? "bg-[#2F855A]"
                  : "bg-[#EE6C4D] hover:bg-[#DC5A3B]"
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              {savingAppearance
                ? "Menyimpan..."
                : savedSection === "appearance"
                ? "Tersimpan!"
                : "Simpan Semua"}
            </button>
          </div>
        </div>

        {/* Custom Product Video Settings for Counter Display TV (/display) */}
        <div className="mt-4 rounded-2xl border-2 border-[#F5DF98] bg-[#FEF5D4]/30 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F5DF98] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EE6C4D] text-white">
                <Film className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-display text-sm font-extrabold text-[#1F3A2B]">
                  Kostum Video Produk di Display Menu TV
                </h3>
                <p className="text-[11px] text-[#5C7265]">
                  Putar video promosi kopi, pouring latte art, atau menu signature (.mp4 / .webm) berdampingan atau bergantian dengan daftar harga!
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDisplayVideoMuted((m) => !m)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition ${
                displayVideoMuted
                  ? "border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B]"
                  : "border-[#EE6C4D] bg-[#EE6C4D] text-white"
              }`}
            >
              {displayVideoMuted ? (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  Audio TV: Muted (Autoplay Aman)
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Audio TV: Bersuara
                </>
              )}
            </button>
          </div>

          {/* Display Mode Selector */}
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {[
              {
                id: "menu_only" as const,
                title: "Menu Saja (Foto)",
                desc: "Kiri: Foto sorotan menu • Kanan: Daftar harga",
              },
              {
                id: "video_and_menu" as const,
                title: "Split Video + Menu (Rekomendasi)",
                desc: "Kiri: Video produk HD loop • Kanan: Daftar harga live",
              },
              {
                id: "video_fullscreen" as const,
                title: "Video Layar Penuh + Menu",
                desc: "Bergantian cinematic video penuh & papan daftar menu",
              },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setDisplayMode(m.id)}
                className={`rounded-xl border-2 p-3 text-left transition ${
                  displayMode === m.id
                    ? "border-[#5D9668] bg-[#E5F3E7]/85 shadow-2xs"
                    : "border-[#DCE7DD] bg-white hover:border-[#B8DABF]"
                }`}
              >
                <p className="font-extrabold text-[#1F3A2B]">{m.title}</p>
                <p className="mt-0.5 text-[10px] text-[#5C7265]">{m.desc}</p>
              </button>
            ))}
          </div>

          {/* Add New Video Product Form */}
          <div className="mt-4 rounded-xl border border-[#DCE7DD] bg-white p-3.5">
            <p className="font-extrabold text-[#1F3A2B]">
              Tambah Video Produk Baru (Upload File .MP4/.WebM atau Tempel URL)
            </p>
            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-12">
              <div className="flex flex-wrap gap-2 sm:col-span-12">
                <input
                  value={newVidUrl}
                  onChange={(e) => setNewVidUrl(e.target.value)}
                  placeholder="URL video .mp4 / .webm atau klik Upload Video dari komputer..."
                  className="min-w-[200px] flex-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#5D9668] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#477A52]">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingVideo ? "Mengunggah..." : "Upload Video (.mp4/.webm)"}
                  <input
                    type="file"
                    accept="video/mp4,video/webm,.mp4,.webm"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadProductVideo(f);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>

              <input
                value={newVidTitle}
                onChange={(e) => setNewVidTitle(e.target.value)}
                placeholder="Judul produk (mis. Kopi Susu Warga Signature)"
                className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 sm:col-span-4"
              />
              <input
                value={newVidSubtitle}
                onChange={(e) => setNewVidSubtitle(e.target.value)}
                placeholder="Deskripsi singkat (mis. Espresso house blend + oat milk creamy)"
                className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 sm:col-span-4"
              />
              <input
                value={newVidPrice}
                onChange={(e) => setNewVidPrice(e.target.value)}
                placeholder="Label harga (mis. Rp28.000)"
                className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 sm:col-span-2"
              />
              <input
                value={newVidBadge}
                onChange={(e) => setNewVidBadge(e.target.value)}
                placeholder="Badge (VIDEO PRODUK)"
                className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 sm:col-span-2"
              />
            </div>
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                onClick={handleAddVideoToPlaylist}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1F3A2B] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#2C523D]"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah ke Playlist Video TV
              </button>
            </div>
          </div>

          {/* Current Playlist Preview */}
          {displayVideos.length > 0 && (
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {displayVideos.map((vid, idx) => (
                <div
                  key={vid.id}
                  className={`flex flex-col overflow-hidden rounded-xl border-2 bg-white ${
                    vid.is_active ? "border-[#B8DABF]" : "border-[#DCE7DD] opacity-60"
                  }`}
                >
                  <div className="relative h-28 bg-black">
                    <video
                      src={vid.video_url}
                      muted
                      playsInline
                      controls
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[9px] font-extrabold text-[#FEF5D4]">
                      #{idx + 1} • {vid.badge_text}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-2.5">
                    <div>
                      <p className="line-clamp-1 font-extrabold text-[#1F3A2B]">
                        {vid.title}
                      </p>
                      <p className="line-clamp-1 text-[10px] text-[#5C7265]">
                        {vid.subtitle}
                      </p>
                      {vid.price_label && (
                        <p className="mt-0.5 font-extrabold text-[#EE6C4D]">
                          {vid.price_label}
                        </p>
                      )}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#DCE7DD] pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDisplayVideos((prev) =>
                            prev.map((v) =>
                              v.id === vid.id ? { ...v, is_active: !v.is_active } : v
                            )
                          )
                        }
                        className={`rounded-lg px-2.5 py-1 text-[10px] font-extrabold ${
                          vid.is_active
                            ? "bg-[#E5F3E7] text-[#2F855A]"
                            : "bg-[#FEF5D4] text-[#92400E]"
                        }`}
                      >
                        {vid.is_active ? "● Tayang" : "○ Dijeda"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDisplayVideos((prev) =>
                            prev.filter((v) => v.id !== vid.id)
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#FCE4E4] px-2 py-1 text-[10px] font-extrabold text-[#DC2626]"
                      >
                        <Trash2 className="h-3 w-3" />
                        Hapus
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>

      {/* Modular CMS Feature Toggles (Starter vs Full CMS Mode) */}
      <section className="mb-6 rounded-2xl border-2 border-[#B7D5F0] bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE7DD] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E3F0FB] text-[#1D4ED8]">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold">
                Manajemen Modul CMS (Aktif / Nonaktifkan Fitur Sesuai Kebutuhan Kafe)
              </h2>
              <p className="text-xs text-[#5C7265]">
                Nyalakan hanya fitur yang dipakai kafe Anda — modul yang dimatikan otomatis disembunyikan dari Sidebar Admin &amp; Landing Page.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingModules}
              onClick={() => {
                const starter: EnabledModules = {
                  hr_payroll: false,
                  facilities: false,
                  recipes_bom: false,
                  events: false,
                  display_tv: false,
                  online_booking: true,
                };
                setEnabledModules(starter);
                saveModulesConfig(starter);
              }}
              className="rounded-xl border border-[#B8DABF] bg-[#FDFCF6] px-3 py-1.5 text-[11px] font-extrabold text-[#1F3A2B] hover:bg-[#E5F3E7]"
            >
              ⚡ Mode Starter (Ringan)
            </button>
            <button
              type="button"
              disabled={savingModules}
              onClick={() => {
                const full: EnabledModules = {
                  hr_payroll: true,
                  facilities: true,
                  recipes_bom: true,
                  events: true,
                  display_tv: true,
                  online_booking: true,
                };
                setEnabledModules(full);
                saveModulesConfig(full);
              }}
              className="rounded-xl bg-[#5D9668] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#477A52]"
            >
              🚀 Mode Full CMS (Semua Aktif)
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              {
                key: "hr_payroll",
                title: "HR, Absensi GPS/Wajah & Payroll",
                desc: "Daftar karyawan, portal absen HP (/attendance), hitung gaji otomatis & slip gaji PDF.",
              },
              {
                key: "facilities",
                title: "Fasilitas Kafe & Karaoke",
                desc: "Kelola ruang Karaoke, Billiard, Meeting Room, paket harga & tampil di Landing Page.",
              },
              {
                key: "recipes_bom",
                title: "Resep Menu & HPP (BOM)",
                desc: "Editor takaran bahan baku per menu, potong stok otomatis & kalkulator margin profit.",
              },
              {
                key: "events",
                title: "Event, Live Music & Nobar",
                desc: "Kelola jadwal acara kafe & tampilkan poster event di Landing Page.",
              },
              {
                key: "display_tv",
                title: "Display Menu TV & Video Produk",
                desc: "Layar TV katalog harga berjalan & playlist video promosi di kasir/bar.",
              },
              {
                key: "online_booking",
                title: "Booking Meja & Pre-Order Online",
                desc: "Pelanggan dapat memilih meja, jadwal kedatangan, dan pre-order menu via web.",
              },
            ] as Array<{ key: keyof EnabledModules; title: string; desc: string }>
          ).map((mod) => {
            const on = enabledModules[mod.key];
            return (
              <label
                key={mod.key}
                className={`flex cursor-pointer items-start justify-between gap-3 rounded-2xl border-2 p-3.5 text-xs transition ${
                  on
                    ? "border-[#5D9668] bg-[#E5F3E7]/50"
                    : "border-[#DCE7DD] bg-[#FDFCF6] opacity-75"
                }`}
              >
                <div>
                  <p className="font-extrabold text-[#1F3A2B]">{mod.title}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#5C7265]">
                    {mod.desc}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) =>
                    setEnabledModules((prev) => ({
                      ...prev,
                      [mod.key]: e.target.checked,
                    }))
                  }
                  className="mt-1 h-4 w-4 shrink-0 accent-[#5D9668]"
                />
              </label>
            );
          })}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={savingModules}
            onClick={() => saveModulesConfig()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#DC5A3B] disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {savingModules ? "Menyimpan Modul..." : "Simpan Konfigurasi Modul CMS"}
          </button>
        </div>
      </section>

      {/* Quick Access Card: Visual Floor Plan / Table Map Layout Studio */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#B8DABF] bg-gradient-to-r from-[#E5F3E7] via-[#FDFCF6] to-[#FEF5D4] p-5 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#5D9668] text-white shadow-xs">
            <PencilRuler className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-block rounded-full bg-[#FEF5D4] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#92400E]">
              Pengaturan Tata Letak Kafe
            </span>
            <h2 className="font-display mt-0.5 text-lg font-extrabold text-[#1F3A2B]">
              Desainer Peta &amp; Layout Meja (Drag-and-Drop)
            </h2>
            <p className="mt-0.5 text-xs text-[#5C7265]">
              Atur posisi meja bundar/persegi/booth/gazebo, tambah zona lantai baru, gambar area Bar, Dapur, Pintu Masuk &amp; Taman — langsung tampil di Layar Kasir (POS).
            </p>
          </div>
        </div>
        <Link
          href="/dashboard/tables?mode=designer"
          className="inline-flex items-center gap-2 rounded-xl bg-[#EE6C4D] px-5 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#DC5A3B]"
        >
          <PencilRuler className="h-4 w-4" />
          Buka Layout Studio Meja
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {/* Operational Mode Card: Single Outlet (1 Cabang) vs Multi-Branch */}
      <form
        onSubmit={saveBranchMode}
        className="mb-6 rounded-2xl border-2 border-[#B7D5F0] bg-white p-5 shadow-2xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE7DD] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E3F0FB] text-[#1D4ED8]">
              {multiBranchEnabled ? (
                <GitBranch className="h-5 w-5" />
              ) : (
                <Store className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold">
                Mode Operasional: 1 Cabang vs Multi-Cabang
              </h2>
              <p className="text-xs text-[#5C7265]">
                Sesuaikan tampilan website, halaman booking, dan pengaturan cabang sesuai skala kafe Anda ({tenant?.name || "Pendopo Coffee"}).
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-extrabold ${
              multiBranchEnabled
                ? "bg-[#E3F0FB] text-[#1D4ED8]"
                : "bg-[#E5F3E7] text-[#2F855A]"
            }`}
          >
            Aktif: {multiBranchEnabled ? `Multi-Cabang (${branches.length} Outlet)` : "1 Cabang Saja"}
          </span>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setMultiBranchEnabled(false)}
            className={`flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition ${
              !multiBranchEnabled
                ? "border-[#5D9668] bg-[#E5F3E7]/75 ring-2 ring-[#5D9668]/25"
                : "border-[#DCE7DD] bg-[#FDFCF6] hover:border-[#B8DABF]"
            }`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#477A52] shadow-2xs">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-sm font-extrabold text-[#1F3A2B]">
                1 Cabang Saja (Single Outlet)
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#5C7265]">
                Cocok jika kafe hanya memiliki 1 lokasi. Dropdown pindah cabang otomatis disembunyikan dari Landing Page &amp; Booking.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMultiBranchEnabled(true)}
            className={`flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition ${
              multiBranchEnabled
                ? "border-[#2563EB] bg-[#E3F0FB]/75 ring-2 ring-[#2563EB]/25"
                : "border-[#DCE7DD] bg-[#FDFCF6] hover:border-[#B7D5F0]"
            }`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#1D4ED8] shadow-2xs">
              <GitBranch className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-sm font-extrabold text-[#1F3A2B]">
                Multi-Cabang ({branches.length} Outlet)
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#5C7265]">
                Aktifkan pemilih cabang di header website, daftar seluruh outlet, serta pajak PBJT &amp; jam buka terpisah per cabang.
              </p>
            </div>
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-3 rounded-xl bg-[#FDFCF6] p-3.5 border border-[#DCE7DD]">
          <label className="min-w-[240px] flex-1 text-xs font-bold">
            {multiBranchEnabled
              ? "Cabang Utama (Default saat pengunjung buka website)"
              : "Pilih 1 Cabang Aktif yang Digunakan"}
            <select
              value={primaryBranchId}
              onChange={(e) => setPrimaryBranchId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#B8DABF] bg-white px-3 py-2 text-xs font-bold text-[#1F3A2B]"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} — {b.city}
                </option>
              ))}
            </select>
          </label>

          <button
            disabled={savingBranchMode}
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#5D9668] px-5 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#477A52] disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {savingBranchMode ? "Menyimpan..." : "Simpan Mode Cabang"}
          </button>
        </div>
      </form>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. Payment Gateway QRIS Settings */}
        <form
          onSubmit={savePaymentGateway}
          className="rounded-2xl border-2 border-[#B8DABF] bg-white p-6 shadow-2xs"
        >
          <div className="flex items-center gap-3 border-b border-[#DCE7DD] pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E5F3E7] text-[#477A52]">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold">
                Payment Gateway &amp; QRIS Dinamis
              </h2>
              <p className="text-xs text-[#5C7265]">
                Dana langsung masuk ke rekening merchant kafe (tanpa penampungan)
              </p>
            </div>
          </div>

          {pg && (
            <div className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="font-bold">
                  Penyedia Pembayaran
                  <select
                    value={pg.provider}
                    onChange={(e) => setPg({ ...pg, provider: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-bold"
                  >
                    <option value="midtrans">Midtrans (GoPay / QRIS)</option>
                    <option value="xendit">Xendit (Sub-Merchant QRIS)</option>
                    <option value="doku">DOKU</option>
                  </select>
                </label>

                <label className="font-bold">
                  Mode Lingkungan
                  <select
                    value={pg.environment}
                    onChange={(e) => setPg({ ...pg, environment: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-bold"
                  >
                    <option value="sandbox">Sandbox (Uji Coba)</option>
                    <option value="production">Production (Live)</option>
                  </select>
                </label>
              </div>

              <label className="block font-bold">
                Merchant ID / Sub-Merchant ID
                <input
                  value={pg.merchant_id}
                  onChange={(e) => setPg({ ...pg, merchant_id: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-mono"
                />
              </label>

              <label className="block font-bold">
                Server Key / API Key Baru (tersimpan: <code className="text-[#5D9668]">{pg.api_key_masked}</code>)
                <input
                  type="password"
                  placeholder="Kosongkan jika tidak ingin mengganti key"
                  value={newApiKey}
                  onChange={(e) => setNewApiKey(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                />
              </label>

              <label className="block font-bold">
                Kategori Merchant BI (Aturan MDR 1 Okt 2026)
                <select
                  value={pg.merchant_tier}
                  onChange={(e) =>
                    setPg({
                      ...pg,
                      merchant_tier: e.target.value as "micro" | "small_medium_large",
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FEF5D4] px-3 py-2.5 font-bold"
                >
                  <option value="micro">Usaha Mikro — Bebas MDR ≤ Rp500.000 (di atasnya 0,3%)</option>
                  <option value="small_medium_large">Usaha Kecil/Menengah/Besar — Bebas MDR ≤ Rp100.000 (di atasnya 0,7%)</option>
                </select>
              </label>

              <div className="flex flex-wrap gap-5 pt-1">
                <label className="inline-flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={pg.qris_enabled}
                    onChange={(e) => setPg({ ...pg, qris_enabled: e.target.checked })}
                    className="h-4 w-4 accent-[#5D9668]"
                  />
                  Aktifkan QRIS Dinamis
                </label>
                <label className="inline-flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={pg.cash_enabled}
                    onChange={(e) => setPg({ ...pg, cash_enabled: e.target.checked })}
                    className="h-4 w-4 accent-[#5D9668]"
                  />
                  Aktifkan Tunai di Kasir
                </label>
              </div>

              <div className="flex items-center gap-2 rounded-xl bg-[#E5F3E7] px-3 py-2 text-[11px] font-semibold text-[#1F3A2B]">
                <ShieldCheck className="h-4 w-4 text-[#477A52]" />
                Webhook HMAC-SHA256 aktif di endpoint <code>POST /webhooks/payment</code>
              </div>

              <button
                type="submit"
                disabled={savingPg}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold text-white transition disabled:opacity-60 ${
                  savedSection === "pg"
                    ? "bg-[#2F855A]"
                    : "bg-[#EE6C4D] hover:bg-[#DC5A3B]"
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                {savingPg
                  ? "Menyimpan..."
                  : savedSection === "pg"
                  ? "Berhasil Disimpan!"
                  : "Simpan Konfigurasi Payment Gateway"}
              </button>
            </div>
          )}
        </form>

        {/* 2. Branch Tax (PBJT), Service Charge & Policy Settings */}
        <form
          onSubmit={saveBranchSettings}
          className="rounded-2xl border-2 border-[#F5DF98] bg-white p-6 shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE7DD] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEF5D4] text-[#B45309]">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-extrabold">
                  Pajak PBJT &amp; Aturan Cabang
                </h2>
                <p className="text-xs text-[#5C7265]">
                  Dapat disesuaikan per cabang mengikuti peraturan daerah
                </p>
              </div>
            </div>
            {multiBranchEnabled ? (
              <select
                value={selectedBranchId}
                onChange={(e) => handleSelectBranch(e.target.value)}
                className="rounded-xl border border-[#F5DF98] bg-[#FEF5D4] px-3 py-2 text-xs font-bold"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-full bg-[#E5F3E7] px-3 py-1 text-xs font-extrabold text-[#2F855A]">
                Mode 1 Cabang: {branches.find((b) => b.id === selectedBranchId)?.name || "Outlet Utama"}
              </span>
            )}
          </div>

          <div className="mt-4 space-y-3.5 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3">
                <label className="block font-bold">
                  Pajak Restoran PBJT (%)
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={25}
                    value={pbjtPct}
                    onChange={(e) => setPbjtPct(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
                  />
                </label>
                <p className="mt-2 text-[10px] font-extrabold uppercase tracking-wider text-[#5C7265]">
                  PBJT Ditanggung Oleh:
                </p>
                <div className="mt-1 grid grid-cols-2 gap-1.5 text-[11px] font-extrabold">
                  <button
                    type="button"
                    onClick={() => setPbjtBorneBy("customer")}
                    className={`rounded-lg border px-2 py-1.5 transition ${
                      pbjtBorneBy === "customer"
                        ? "border-[#5D9668] bg-[#5D9668] text-white"
                        : "border-[#DCE7DD] bg-white text-[#5C7265]"
                    }`}
                  >
                    Pembeli
                  </button>
                  <button
                    type="button"
                    onClick={() => setPbjtBorneBy("cafe")}
                    className={`rounded-lg border px-2 py-1.5 transition ${
                      pbjtBorneBy === "cafe"
                        ? "border-[#EE6C4D] bg-[#EE6C4D] text-white"
                        : "border-[#DCE7DD] bg-white text-[#5C7265]"
                    }`}
                  >
                    Kafe / Owner
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3">
                <label className="block font-bold">
                  Service Charge (%)
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={20}
                    value={servicePct}
                    onChange={(e) => setServicePct(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
                  />
                </label>
                <p className="mt-2 text-[10px] font-extrabold uppercase tracking-wider text-[#5C7265]">
                  Service Ditanggung Oleh:
                </p>
                <div className="mt-1 grid grid-cols-2 gap-1.5 text-[11px] font-extrabold">
                  <button
                    type="button"
                    onClick={() => setServiceBorneBy("customer")}
                    className={`rounded-lg border px-2 py-1.5 transition ${
                      serviceBorneBy === "customer"
                        ? "border-[#5D9668] bg-[#5D9668] text-white"
                        : "border-[#DCE7DD] bg-white text-[#5C7265]"
                    }`}
                  >
                    Pembeli
                  </button>
                  <button
                    type="button"
                    onClick={() => setServiceBorneBy("cafe")}
                    className={`rounded-lg border px-2 py-1.5 transition ${
                      serviceBorneBy === "cafe"
                        ? "border-[#EE6C4D] bg-[#EE6C4D] text-white"
                        : "border-[#DCE7DD] bg-white text-[#5C7265]"
                    }`}
                  >
                    Kafe / Owner
                  </button>
                </div>
              </div>
            </div>

            {/* Live Pricing Simulation Preview */}
            {(() => {
              const sampleBase = 100000;
              const sampleSvc =
                serviceBorneBy === "cafe" ? 0 : Math.floor((sampleBase * servicePct) / 100);
              const samplePbjt =
                pbjtBorneBy === "cafe"
                  ? 0
                  : Math.floor(((sampleBase + sampleSvc) * pbjtPct) / 100);
              const sampleTotal = sampleBase + sampleSvc + samplePbjt;
              return (
                <div className="rounded-xl border border-[#B8DABF] bg-[#E5F3E7]/65 px-3.5 py-2.5 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#1F3A2B]">
                    <span>Simulasi Pesanan Rp100.000 (Dine-In):</span>
                    <span className="tabular-nums text-sm font-extrabold text-[#EE6C4D]">
                      Pembeli Bayar {formatRp(sampleTotal)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-[#5C7265]">
                    {pbjtBorneBy === "cafe" && serviceBorneBy === "cafe"
                      ? "Harga Nett! Baik PBJT maupun Service Charge ditanggung Kafe/Owner (Rp0 tambahan di tagihan pembeli)."
                      : `Service: ${
                          serviceBorneBy === "cafe" ? "Ditanggung Kafe (Rp0)" : formatRp(sampleSvc)
                        } • PBJT: ${
                          pbjtBorneBy === "cafe" ? "Ditanggung Kafe (Rp0)" : formatRp(samplePbjt)
                        }`}
                  </p>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="font-bold">
                Jam Operasional
                <input
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                />
              </label>

              <label className="font-bold">
                Toleransi Telat Booking (Menit)
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={lateMins}
                  onChange={(e) => setLateMins(Number(e.target.value))}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                />
              </label>
            </div>

            <label className="block font-bold">
              Kebijakan Pengembalian DP Booking
              <textarea
                rows={2}
                value={dpPolicy}
                onChange={(e) => setDpPolicy(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
              />
            </label>

            <label className="inline-flex items-center gap-2 font-bold">
              <input
                type="checkbox"
                checked={branchOpen}
                onChange={(e) => setBranchOpen(e.target.checked)}
                className="h-4 w-4 accent-[#5D9668]"
              />
              Cabang Sedang Buka Menerima Order Online &amp; Booking
            </label>

            <button
              type="submit"
              disabled={savingBranch}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold text-white transition disabled:opacity-60 ${
                savedSection === "branch"
                  ? "bg-[#2F855A]"
                  : "bg-[#5D9668] hover:bg-[#477A52]"
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              {savingBranch
                ? "Menyimpan..."
                : savedSection === "branch"
                ? "Pengaturan Cabang Tersimpan!"
                : "Simpan Pengaturan Cabang"}
            </button>
          </div>
        </form>

        {/* 3. Promo & Voucher Engine */}
        <section className="rounded-2xl border-2 border-[#F3BFC2] bg-white p-6 shadow-2xs lg:col-span-2">
          <div className="flex items-center gap-3 border-b border-[#DCE7DD] pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FCE4E4] text-[#EE6C4D]">
              <Tag className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold">
                Mesin Promo &amp; Voucher (Dihitung di Server)
              </h2>
              <p className="text-xs text-[#5C7265]">
                Atur kode diskon persen, potongan nominal, atau BOGO yang otomatis divalidasi backend
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-6 lg:grid-cols-12">
            <div className="space-y-2.5 lg:col-span-7">
              {promos.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-4 py-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[#EE6C4D] px-2.5 py-0.5 font-extrabold text-white">
                        {p.code}
                      </span>
                      <span className="font-bold text-[#1F3A2B]">{p.name}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#5C7265]">
                      Tipe: {p.promo_type.toUpperCase()} • Nilai:{" "}
                      {p.promo_type === "percent"
                        ? `${p.discount_value}%`
                        : formatRp(p.discount_value)}{" "}
                      • Min belanja: {formatRp(p.min_spend)} • Terpakai: {p.quota_used}/
                      {p.quota_total ?? "∞"}
                    </p>
                  </div>
                  <button
                    onClick={() => handleTogglePromo(p.id)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                      p.is_active
                        ? "bg-[#E5F3E7] text-[#2F855A]"
                        : "bg-[#FCE4E4] text-[#DC2626]"
                    }`}
                  >
                    {p.is_active ? "Aktif" : "Nonaktif"}
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleCreatePromo}
              className="space-y-3 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4]/35 p-4 text-xs lg:col-span-5"
            >
              <p className="font-display text-sm font-extrabold">Buat Promo Baru</p>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  placeholder="Kode (MATCHA20)"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  className="rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold uppercase"
                />
                <select
                  value={promoType}
                  onChange={(e) =>
                    setPromoType(e.target.value as "percent" | "fixed" | "bogo")
                  }
                  className="rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
                >
                  <option value="percent">Diskon Persen (%)</option>
                  <option value="fixed">Potongan Nominal (Rp)</option>
                  <option value="bogo">Beli 1 Gratis 1</option>
                </select>
              </div>
              <input
                required
                placeholder="Nama promo (mis. Promo Matcha Weekend)"
                value={promoName}
                onChange={(e) => setPromoName(e.target.value)}
                className="w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <label className="font-bold">
                  Nilai ({promoType === "percent" ? "%" : "Rp"})
                  <input
                    type="number"
                    min={0}
                    value={promoValue}
                    onChange={(e) => setPromoValue(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
                <label className="font-bold">
                  Min Belanja (Rp)
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={promoMinSpend}
                    onChange={(e) => setPromoMinSpend(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={savingPromo}
                className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-white transition disabled:opacity-60 ${
                  savedSection === "promo"
                    ? "bg-[#2F855A]"
                    : "bg-[#EE6C4D] hover:bg-[#DC5A3B]"
                }`}
              >
                <Plus className="h-4 w-4" />
                {savingPromo
                  ? "Menyimpan..."
                  : savedSection === "promo"
                  ? "Promo Diaktifkan!"
                  : "Aktifkan Promo"}
              </button>
            </form>
          </div>
        </section>

        {/* 4. Keamanan Akun: Ganti Kata Sandi & PIN Otorisasi */}
        <form
          onSubmit={handleChangeCredentials}
          className="rounded-2xl border-2 border-[#B8DABF] bg-white p-6 shadow-2xs lg:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE7DD] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F3A2B] text-[#FEF5D4]">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-extrabold">
                  Keamanan Akun &amp; Ganti Kata Sandi / PIN
                </h2>
                <p className="text-xs text-[#5C7265]">
                  Ganti kata sandi default &amp; PIN 4–6 digit akun Anda ({session.user.email}) sebelum kafe mulai beroperasi online.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5F3E7] px-3 py-1 text-[11px] font-extrabold text-[#2F855A]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Enkripsi Salted Hash + Anti Brute-Force Aktif
            </span>
          </div>

          <div className="mt-4 grid gap-3 text-xs md:grid-cols-3">
            <label className="font-bold">
              Kata Sandi Saat Ini *
              <input
                required
                type="password"
                placeholder="Masukkan sandi saat ini"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
              />
            </label>
            <label className="font-bold">
              Kata Sandi Baru (Min. 8 karakter)
              <input
                type="password"
                minLength={8}
                placeholder="Kosongkan jika tidak diganti"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
              />
            </label>
            <label className="font-bold">
              PIN Otorisasi Baru (4–6 digit angka)
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="Kosongkan jika tidak diganti"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-mono"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-[#5C7265]">
              Semua perubahan kata sandi &amp; PIN dicatat di Audit Log Owner. Percobaan login salah lebih dari 5× akan diblokir otomatis selama 5 menit.
            </p>
            <button
              type="submit"
              disabled={savingSecurity}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white transition disabled:opacity-60 ${
                savedSection === "security"
                  ? "bg-[#2F855A]"
                  : "bg-[#1F3A2B] hover:bg-[#2C523D]"
              }`}
            >
              <KeyRound className="h-4 w-4" />
              {savingSecurity
                ? "Memperbarui..."
                : savedSection === "security"
                ? "Sandi & PIN Diperbarui!"
                : "Perbarui Sandi / PIN"}
            </button>
          </div>
        </form>

        {/* 5. Kunci Jaringan Lokal POS & Dapur KDS (Saat Website Dipublikasikan Online) */}
        <form
          onSubmit={saveNetworkSecurity}
          className="rounded-2xl border-2 border-[#B7D5F0] bg-white p-6 shadow-2xs lg:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE7DD] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E3F0FB] text-[#1D4ED8]">
                <Wifi className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-extrabold">
                  Kunci Akses Lokal: Kasir (POS) &amp; Layar Dapur (KDS)
                </h2>
                <p className="text-xs text-[#5C7265]">
                  Website publik &amp; booking tetap terbuka untuk pelanggan, sementara Kasir POS &amp; Dapur KDS dikunci khusus Wi-Fi / LAN lokal kafe.
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/users"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]"
            >
              <Users className="h-3.5 w-3.5 text-[#477A52]" />
              Kelola Semua User Staf
            </Link>
          </div>

          <div className="mt-4 grid gap-4 text-xs lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              <label className="flex items-start justify-between gap-3 rounded-xl border-2 border-[#B8DABF] bg-[#E5F3E7]/60 p-3.5 font-bold">
                <div>
                  <p className="text-[#1F3A2B]">
                    🔒 Kunci API Kasir (POS) &amp; Dapur (KDS) Khusus Jaringan Lokal Kafe
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-[#5C7265]">
                    Otomatis mengizinkan hanya komputer lokal (<code>127.0.0.1</code>), LAN/Wi-Fi internal kafe (<code>192.168.x.x</code>, <code>10.x.x.x</code>, <code>172.16-31.x.x</code>), serta VPN Tailscale (<code>100.64.x.x</code>). IP internet publik langsung ditolak (<code>403</code>).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={localOnlyPosKds}
                  onChange={(e) => setLocalOnlyPosKds(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#5D9668]"
                />
              </label>

              <label className="flex items-start justify-between gap-3 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5 font-bold">
                <div>
                  <p className="text-[#1F3A2B]">
                    Opsional: Kunci juga Panel Dashboard Owner/Admin hanya di Jaringan Lokal
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-[#5C7265]">
                    Biarkan <strong>nonaktif</strong> jika Owner ingin tetap bisa memantau omzet &amp; laporan dari HP di luar kafe.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={blockDashboardPublic}
                  onChange={(e) => setBlockDashboardPublic(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#EE6C4D]"
                />
              </label>
            </div>

            <div className="lg:col-span-5">
              <label className="block font-bold">
                Whitelist IP Tambahan (Opsional — 1 IP per baris)
                <textarea
                  rows={4}
                  value={allowedIpsText}
                  onChange={(e) => setAllowedIpsText(e.target.value)}
                  placeholder={"Contoh IP Static Router Wi-Fi Kafe:\n103.120.45.10\n100.64."}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3 font-mono text-xs"
                />
              </label>
              <button
                type="submit"
                disabled={savingNetSec}
                className={`mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold text-white transition disabled:opacity-60 ${
                  savedSection === "netsec"
                    ? "bg-[#2F855A]"
                    : "bg-[#1D4ED8] hover:bg-[#1E40AF]"
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                {savingNetSec
                  ? "Menyimpan..."
                  : savedSection === "netsec"
                  ? "Kunci Jaringan Lokal Tersimpan!"
                  : "Simpan Kunci Jaringan Lokal"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </DashboardShell>
  );
}
