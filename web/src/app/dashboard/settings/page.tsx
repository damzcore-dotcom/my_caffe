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
  Layers,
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

type SettingsTab = "brand" | "modules" | "payment" | "promo_tv" | "security";

const SETTINGS_TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: typeof Palette;
}> = [
  { id: "brand", label: "Identitas & Tema", icon: Palette },
  { id: "modules", label: "Modul & Cabang", icon: Layers },
  { id: "payment", label: "Payment & Pajak", icon: CreditCard },
  { id: "promo_tv", label: "Promo & Display TV", icon: Tag },
  { id: "security", label: "Keamanan", icon: ShieldCheck },
];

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
  const [activeTab, setActiveTab] = useState<SettingsTab>("brand");
  const [multiBranchEnabled, setMultiBranchEnabled] = useState<boolean>(true);
  const [primaryBranchId, setPrimaryBranchId] = useState<string>("");
  const [savingBranchMode, setSavingBranchMode] = useState<boolean>(false);
  const [pg, setPg] = useState<PaymentGatewaySettings | null>(null);
  const [newApiKey, setNewApiKey] = useState("");
  const [branches, setBranches] = useState<Branch[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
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
  const [selectedTheme, setSelectedTheme] =
    useState<CafeThemeId>("vibrant_matcha");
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
    | "branchMode"
    | "pg"
    | "branch"
    | "promo"
    | "security"
    | "netsec"
    | "appearance"
    | "modules"
    | null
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
  const [pbjtBorneBy, setPbjtBorneBy] = useState<"customer" | "cafe">(
    "customer"
  );
  const [serviceBorneBy, setServiceBorneBy] = useState<"customer" | "cafe">(
    "customer"
  );
  const [openingHours, setOpeningHours] = useState("07:00 - 22:00");
  const [lateMins, setLateMins] = useState(15);
  const [dpPolicy, setDpPolicy] = useState("");
  const [bookingFeeAmount, setBookingFeeAmount] = useState(50000);
  const [bookingFeeMode, setBookingFeeMode] = useState<"deposit" | "table_fee">(
    "deposit"
  );
  const [branchOpen, setBranchOpen] = useState(true);

  // New promo form
  const [promoCode, setPromoCode] = useState("");
  const [promoName, setPromoName] = useState("");
  const [promoType, setPromoType] = useState<"percent" | "fixed" | "bogo">(
    "percent"
  );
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
        setBlockDashboardPublic(
          setRes.network_security.block_dashboard_from_public
        );
        setAllowedIpsText(setRes.network_security.allowed_staff_ips.join("\n"));
      }
      setPromos(promoRes);

      if (setRes.branches.length > 0 && !selectedBranchId) {
        const b =
          setRes.branches.find(
            (x) => x.id === setRes.tenant.primary_branch_id
          ) || setRes.branches[0];
        setSelectedBranchId(b.id);
        setPbjtPct(b.pbjt_rate_bps / 100);
        setServicePct(b.service_charge_bps / 100);
        setPbjtBorneBy(b.pbjt_borne_by === "cafe" ? "cafe" : "customer");
        setServiceBorneBy(b.service_borne_by === "cafe" ? "cafe" : "customer");
        setOpeningHours(b.opening_hours);
        setLateMins(b.late_policy_minutes);
        setDpPolicy(b.dp_refund_policy);
        setBookingFeeAmount(b.booking_fee_amount ?? 50000);
        setBookingFeeMode(
          b.booking_fee_mode === "table_fee" ? "table_fee" : "deposit"
        );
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
      setBookingFeeAmount(b.booking_fee_amount ?? 50000);
      setBookingFeeMode(
        b.booking_fee_mode === "table_fee" ? "table_fee" : "deposit"
      );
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
          ? "Mode Multi-Cabang aktif. Pilihan cabang kini tampil di website & halaman booking."
          : "Mode 1 Cabang (Single Outlet) aktif. Dropdown pindah cabang disembunyikan dari website.",
      });
    } catch (err) {
      setNotice({
        type: "err",
        text:
          err instanceof Error ? err.message : "Gagal menyimpan mode cabang",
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
        text: `Pengaturan Payment Gateway (${updated.provider.toUpperCase()} • ${updated.environment}) berhasil disimpan.`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Hanya Owner yang dapat mengubah Payment Gateway",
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
          booking_fee_amount: Math.max(0, Number(bookingFeeAmount) || 0),
          booking_fee_mode: bookingFeeMode,
          is_open: branchOpen,
        }),
      });
      setSavedSection("branch");
      setNotice({
        type: "ok",
        text: "Pengaturan pajak PBJT, Service Charge, dan kebijakan cabang berhasil disimpan.",
      });
      await loadSettings();
    } catch (err) {
      setNotice({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan pengaturan cabang",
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
      setNotice({ type: "ok", text: "Promo baru berhasil diaktifkan." });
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
      setNotice({ type: "ok", text: "Status promo berhasil diperbarui." });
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
      const res = await authFetch<{ message: string }>(
        "/auth/change-credentials",
        {
          method: "POST",
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword.trim() || null,
            new_pin: newPin.trim() || null,
          }),
        }
      );
      setCurrentPassword("");
      setNewPassword("");
      setNewPin("");
      setSavedSection("security");
      setNotice({ type: "ok", text: res.message });
    } catch (err) {
      setNotice({
        type: "err",
        text:
          err instanceof Error ? err.message : "Gagal memperbarui kredensial",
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
          ? "Kunci Jaringan Lokal POS & KDS aktif. Akses dari internet publik ke Kasir dan Dapur ditolak otomatis."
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
        text: "Ukuran video terlalu besar. Maksimal 60 MB (.mp4 atau .webm).",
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
        throw new Error(
          errJson?.error?.message || `Gagal upload video (HTTP ${res.status})`
        );
      }
      const uploaded = (await res.json()) as { url: string; filename: string };
      setNewVidUrl(uploaded.url);
      if (!newVidTitle.trim()) {
        setNewVidTitle(
          file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ")
        );
      }
      setNotice({
        type: "ok",
        text: `Video "${file.name}" berhasil diunggah. Klik "Tambah ke Playlist" lalu "Simpan Display TV".`,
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
      text: `Video "${item.title}" ditambahkan ke playlist. Klik "Simpan Pengaturan Display TV" agar langsung tayang.`,
    });
  }

  async function handleUploadCafeLogo(file: File) {
    if (file.size > 8 * 1024 * 1024) {
      setNotice({
        type: "err",
        text: "Ukuran file logo maksimal 8 MB (PNG/JPG/WebP).",
      });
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
      applyCafeBrand({
        name: cafeName,
        tagline: cafeTagline,
        logo_url: res.url,
      });
      setNotice({
        type: "ok",
        text: "Logo kafe berhasil diunggah. Klik tombol Simpan agar tersimpan permanen di seluruh CMS & laporan.",
      });
    } catch (err) {
      setNotice({
        type: "err",
        text:
          err instanceof Error ? err.message : "Gagal mengunggah logo kafe",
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
      setSavedSection("modules");
      setNotice({
        type: "ok",
        text: "Konfigurasi Modul CMS berhasil disimpan. Menu sidebar dan tampilan Landing Page langsung menyesuaikan.",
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
        window.dispatchEvent(
          new CustomEvent("mycaffe:theme-changed", { detail: applied })
        );
      }
      const themeName =
        CAFE_THEMES.find((t) => t.id === applied)?.name || applied;
      setSavedSection("appearance");
      setNotice({
        type: "ok",
        text: `Identitas "${updated.name}"${
          updated.logo_url ? " & Logo Kafe" : ""
        }, tema "${themeName}", serta konfigurasi Display TV berhasil disimpan.`,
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
      title="Pengaturan Sistem"
      subtitle="Kelola identitas kafe, tema tampilan, modul aktif, cabang, pembayaran QRIS, pajak PBJT, promo, dan keamanan."
    >
      {/* Mobile-Safe Floating Toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-4 right-4 z-50 flex items-start gap-3 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg transition sm:bottom-5 sm:left-auto sm:right-5 sm:max-w-md ${
            notice.type === "ok"
              ? "border-[#5D9668] bg-[#1F3A2B] text-white"
              : "border-[#DC2626] bg-[#991B1B] text-white"
          }`}
        >
          {notice.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-200" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
              {notice.type === "ok" ? "Tersimpan" : "Perhatian"}
            </p>
            <p className="mt-0.5 leading-snug text-white">{notice.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Clean 5-Tab Navigation Bar */}
      <div className="mb-6 border-b border-[#DCE7DD]">
        <nav
          aria-label="Kategori Pengaturan"
          className="-mb-px flex items-center gap-1 overflow-x-auto pb-px"
        >
          {SETTINGS_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#5D9668] text-[#1F3A2B]"
                    : "border-transparent text-[#5C7265] hover:border-[#B8DABF] hover:text-[#1F3A2B]"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    active ? "text-[#477A52]" : "text-[#5C7265]"
                  }`}
                  strokeWidth={1.75}
                />
                {label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: IDENTITAS KAFE & TEMA SISTEM                               */}
      {/* ================================================================= */}
      {activeTab === "brand" && (
        <form onSubmit={saveAppearanceSettings} className="space-y-6">
          {/* Brand Identity & Logo */}
          <section className="rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE7DD]/60 pb-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                  Identitas &amp; Logo Kafe
                </h2>
                <p className="mt-0.5 text-xs text-[#5C7265]">
                  Otomatis diterapkan pada Website, Sidebar CMS, POS, KDS, Display TV, Struk, Slip Gaji, dan Laporan PDF.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 text-xs lg:col-span-7">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <label className="block font-medium text-[#1F3A2B]">
                    Nama Kafe Resmi
                    <input
                      type="text"
                      required
                      value={cafeName}
                      onChange={(e) => setCafeName(e.target.value)}
                      placeholder="Contoh: Pendopo Coffee"
                      className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-semibold text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                    />
                  </label>
                  <label className="block font-medium text-[#1F3A2B]">
                    Tagline / Subtitle
                    <input
                      type="text"
                      value={cafeTagline}
                      onChange={(e) => setCafeTagline(e.target.value)}
                      placeholder="#TimelessCoffee • Purwakarta"
                      className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                    />
                  </label>
                </div>

                <div>
                  <label className="block font-medium text-[#1F3A2B]">
                    URL Logo (Rekomendasi PNG Transparan Rasio 1:1)
                    <input
                      type="text"
                      value={cafeLogoUrl}
                      onChange={(e) => setCafeLogoUrl(e.target.value)}
                      placeholder="https://... atau unggah file di bawah"
                      className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-mono text-[11px] text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                    />
                  </label>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]">
                      <Upload className="h-3.5 w-3.5 text-[#477A52]" />
                      {uploadingLogo ? "Mengunggah..." : "Unggah Logo (PNG/JPG/WebP)"}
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
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#F3BFC2] bg-[#FCE4E4] px-3 py-2 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#DC2626] hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus Logo
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 3-Surface Precision Preview */}
              <div className="space-y-2.5 lg:col-span-5">
                <p className="text-[11px] font-semibold text-[#5C7265]">
                  Pratinjau Presisi Logo
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex items-center gap-2.5 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3">
                    <CafeBrandLogo
                      logoUrl={cafeLogoUrl}
                      cafeName={cafeName}
                      size="sm"
                      variant="matcha"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#1F3A2B]">
                        {cafeName || "Nama Kafe"}
                      </p>
                      <p className="truncate text-[10px] text-[#5C7265]">
                        Website &amp; Sidebar
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl border border-[#2F5740] bg-[#1F3A2B] p-3 text-white">
                    <CafeBrandLogo
                      logoUrl={cafeLogoUrl}
                      cafeName={cafeName}
                      size="sm"
                      variant="dark"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">
                        {cafeName || "Nama Kafe"}
                      </p>
                      <p className="truncate text-[10px] text-[#B8DABF]">
                        KDS &amp; Display TV
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5">
                  <CafeBrandLogo
                    logoUrl={cafeLogoUrl}
                    cafeName={cafeName}
                    size="xs"
                    variant="matcha"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold text-[#1F3A2B]">
                      Kop Laporan Keuangan &amp; Slip Gaji PDF
                    </p>
                    <p className="text-[10px] text-[#5C7265]">
                      Proporsi otomatis terkunci (object-contain)
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 5-Theme Visual Selector */}
          <section className="rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:p-6">
            <div className="border-b border-[#DCE7DD]/60 pb-4">
              <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                Tema Tampilan Sistem
              </h2>
              <p className="mt-0.5 text-xs text-[#5C7265]">
                Klik kartu tema untuk pratinjau langsung, lalu tekan Simpan untuk menerapkan ke seluruh perangkat.
              </p>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
                    className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                      active
                        ? "border-[#5D9668] ring-2 ring-[#5D9668]/25"
                        : "border-[#DCE7DD] hover:border-[#B8DABF]"
                    }`}
                  >
                    <div
                      className="relative flex h-24 w-full flex-col justify-between p-3"
                      style={{
                        backgroundColor: theme.swatches.canvas,
                        color: theme.swatches.text,
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="rounded px-1.5 py-0.5 text-[9px] font-semibold"
                          style={{
                            backgroundColor: theme.swatches.primary,
                            color: "#FFFFFF",
                          }}
                        >
                          0{idx + 1}
                        </span>
                        <div className="flex gap-1">
                          <span
                            className="h-2.5 w-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: theme.swatches.primary }}
                          />
                          <span
                            className="h-2.5 w-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: theme.swatches.accent }}
                          />
                        </div>
                      </div>
                      <div>
                        <p
                          className="text-sm font-bold leading-tight"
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
                            className="inline-block rounded px-1.5 py-0.5 text-[8px] font-semibold text-white"
                            style={{ backgroundColor: theme.swatches.accent }}
                          >
                            Aksi
                          </span>
                          <span
                            className="inline-block h-2.5 w-8 rounded border"
                            style={{
                              backgroundColor: theme.swatches.card,
                              borderColor: theme.isDark ? "#3A312A" : "#DDD6CC",
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col justify-between bg-white p-3">
                      <div>
                        <p className="text-xs font-semibold leading-snug text-[#1F3A2B]">
                          {theme.name}
                        </p>
                        <p className="mt-0.5 text-[10px] text-[#5C7265]">
                          {theme.tagline}
                        </p>
                      </div>
                      <p
                        className={`mt-2 text-[10px] font-semibold ${
                          active ? "text-[#477A52]" : "text-[#5C7265]"
                        }`}
                      >
                        {active ? "Aktif saat ini" : "Pratinjau tema"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex justify-end border-t border-[#DCE7DD]/60 pt-4">
              <button
                type="submit"
                disabled={savingAppearance}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5D9668] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-50 sm:w-auto"
              >
                <CheckCircle2 className="h-4 w-4" />
                {savingAppearance
                  ? "Menyimpan..."
                  : savedSection === "appearance"
                  ? "Identitas & Tema Tersimpan"
                  : "Simpan Identitas & Tema"}
              </button>
            </div>
          </section>
        </form>
      )}

      {/* ================================================================= */}
      {/* TAB 2: MODUL CMS & MODE CABANG                                    */}
      {/* ================================================================= */}
      {activeTab === "modules" && (
        <div className="space-y-6">
          {/* Modular CMS Toggles */}
          <section className="rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE7DD]/60 pb-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                  Manajemen Modul CMS
                </h2>
                <p className="mt-0.5 text-xs text-[#5C7265]">
                  Aktifkan fitur sesuai skala kafe. Modul yang dimatikan disembunyikan dari Sidebar &amp; Landing Page tanpa menghapus data.
                </p>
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
                  className="rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-1.5 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]"
                >
                  Mode Starter (Ringan)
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
                  className="rounded-lg bg-[#5D9668] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52]"
                >
                  Mode Full CMS
                </button>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  {
                    key: "hr_payroll",
                    title: "HR, Absensi GPS/Wajah & Payroll",
                    desc: "Daftar karyawan, portal absen HP (/attendance), penggajian & slip gaji PDF.",
                  },
                  {
                    key: "facilities",
                    title: "Fasilitas Kafe & Karaoke",
                    desc: "Ruang Karaoke, Billiard, Meeting Room, paket harga & katalog Landing Page.",
                  },
                  {
                    key: "recipes_bom",
                    title: "Resep Menu & HPP (BOM)",
                    desc: "Takaran bahan baku per menu, potong stok otomatis & kalkulasi margin.",
                  },
                  {
                    key: "events",
                    title: "Event, Live Music & Nobar",
                    desc: "Jadwal acara kafe & tampilan poster event di Landing Page.",
                  },
                  {
                    key: "display_tv",
                    title: "Display Menu TV & Video",
                    desc: "Layar TV katalog harga berjalan & playlist video promosi di kasir/bar.",
                  },
                  {
                    key: "online_booking",
                    title: "Booking Meja & Pre-Order",
                    desc: "Pelanggan memilih meja, jadwal kedatangan, dan pre-order menu via web.",
                  },
                ] as Array<{
                  key: keyof EnabledModules;
                  title: string;
                  desc: string;
                }>
              ).map((mod) => {
                const on = enabledModules[mod.key];
                return (
                  <label
                    key={mod.key}
                    className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3.5 text-xs transition-colors ${
                      on
                        ? "border-[#5D9668] bg-[#E5F3E7]/50"
                        : "border-[#DCE7DD] bg-[#FDFCF6] opacity-75"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1F3A2B]">{mod.title}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#5C7265]">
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
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[#5D9668]"
                    />
                  </label>
                );
              })}
            </div>

            <div className="mt-5 flex justify-end border-t border-[#DCE7DD]/60 pt-4">
              <button
                type="button"
                disabled={savingModules}
                onClick={() => saveModulesConfig()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5D9668] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-50 sm:w-auto"
              >
                <CheckCircle2 className="h-4 w-4" />
                {savingModules
                  ? "Menyimpan..."
                  : savedSection === "modules"
                  ? "Modul Tersimpan"
                  : "Simpan Konfigurasi Modul"}
              </button>
            </div>
          </section>

          {/* Single Outlet vs Multi-Branch Mode */}
          <form
            onSubmit={saveBranchMode}
            className="rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE7DD]/60 pb-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                  Mode Operasional Cabang
                </h2>
                <p className="mt-0.5 text-xs text-[#5C7265]">
                  Tentukan apakah {tenant?.name || "kafe Anda"} beroperasi dengan 1 outlet tunggal atau multi-cabang.
                </p>
              </div>
              <span className="rounded-md bg-[#E5F3E7] px-2.5 py-1 text-[11px] font-semibold text-[#1F3A2B]">
                {multiBranchEnabled
                  ? `Multi-Cabang (${branches.length} Outlet)`
                  : "1 Cabang Tunggal"}
              </span>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setMultiBranchEnabled(false)}
                className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-colors ${
                  !multiBranchEnabled
                    ? "border-[#5D9668] bg-[#E5F3E7]/50"
                    : "border-[#DCE7DD] bg-[#FDFCF6] hover:border-[#B8DABF]"
                }`}
              >
                <Store className="mt-0.5 h-4 w-4 shrink-0 text-[#477A52]" />
                <div>
                  <p className="text-sm font-semibold text-[#1F3A2B]">
                    1 Cabang Saja (Single Outlet)
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#5C7265]">
                    Dropdown pindah cabang otomatis disembunyikan dari Landing Page &amp; Booking.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMultiBranchEnabled(true)}
                className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-colors ${
                  multiBranchEnabled
                    ? "border-[#5D9668] bg-[#E5F3E7]/50"
                    : "border-[#DCE7DD] bg-[#FDFCF6] hover:border-[#B8DABF]"
                }`}
              >
                <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-[#477A52]" />
                <div>
                  <p className="text-sm font-semibold text-[#1F3A2B]">
                    Multi-Cabang ({branches.length} Outlet)
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#5C7265]">
                    Aktifkan pemilih cabang di header website serta aturan pajak &amp; jam buka terpisah per cabang.
                  </p>
                </div>
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-4 sm:flex-row sm:items-end">
              <label className="min-w-0 flex-1 text-xs font-medium text-[#1F3A2B]">
                {multiBranchEnabled
                  ? "Cabang Utama (Default saat pengunjung buka website)"
                  : "Pilih 1 Cabang Aktif"}
                <select
                  value={primaryBranchId}
                  onChange={(e) => setPrimaryBranchId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-white px-3 py-2 text-xs font-semibold text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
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
                className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#5D9668] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-50 sm:w-auto"
              >
                <CheckCircle2 className="h-4 w-4" />
                {savingBranchMode
                  ? "Menyimpan..."
                  : savedSection === "branchMode"
                  ? "Tersimpan"
                  : "Simpan Mode Cabang"}
              </button>
            </div>
          </form>

          {/* Clean Shortcut Row to Floor Plan Studio */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <PencilRuler className="mt-0.5 h-5 w-5 shrink-0 text-[#477A52]" />
              <div>
                <h3 className="font-display text-sm font-bold text-[#1F3A2B]">
                  Desainer Peta &amp; Layout Meja
                </h3>
                <p className="mt-0.5 text-xs text-[#5C7265]">
                  Atur posisi meja, zona lantai, area Bar, Dapur, dan Gazebo secara visual untuk Layar Kasir (POS).
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/tables?mode=designer"
              className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-4 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7] sm:w-auto"
            >
              Buka Layout Studio
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: PAYMENT GATEWAY & PAJAK CABANG                             */}
      {/* ================================================================= */}
      {activeTab === "payment" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Payment Gateway QRIS */}
          <form
            onSubmit={savePaymentGateway}
            className="rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:p-6"
          >
            <div className="flex items-start gap-3 border-b border-[#DCE7DD]/60 pb-4">
              <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-[#477A52]" />
              <div>
                <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                  Payment Gateway &amp; QRIS Dinamis
                </h2>
                <p className="mt-0.5 text-xs text-[#5C7265]">
                  Dana masuk langsung ke rekening merchant kafe (Midtrans / Xendit / DOKU).
                </p>
              </div>
            </div>

            {pg && (
              <div className="mt-4 space-y-4 text-xs">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <label className="font-medium text-[#1F3A2B]">
                    Penyedia Pembayaran
                    <select
                      value={pg.provider}
                      onChange={(e) =>
                        setPg({ ...pg, provider: e.target.value })
                      }
                      className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-semibold text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                    >
                      <option value="midtrans">Midtrans (GoPay / QRIS)</option>
                      <option value="xendit">Xendit (Sub-Merchant QRIS)</option>
                      <option value="doku">DOKU</option>
                    </select>
                  </label>

                  <label className="font-medium text-[#1F3A2B]">
                    Mode Lingkungan
                    <select
                      value={pg.environment}
                      onChange={(e) =>
                        setPg({ ...pg, environment: e.target.value })
                      }
                      className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-semibold text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                    >
                      <option value="sandbox">Sandbox (Uji Coba)</option>
                      <option value="production">Production (Live)</option>
                    </select>
                  </label>
                </div>

                <label className="block font-medium text-[#1F3A2B]">
                  Merchant ID / Sub-Merchant ID
                  <input
                    value={pg.merchant_id}
                    onChange={(e) =>
                      setPg({ ...pg, merchant_id: e.target.value })
                    }
                    className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-mono text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                  />
                </label>

                <label className="block font-medium text-[#1F3A2B]">
                  Server Key / API Key Baru{" "}
                  <span className="font-normal text-[#5C7265]">
                    (tersimpan:{" "}
                    <code className="text-[#477A52]">{pg.api_key_masked}</code>)
                  </span>
                  <input
                    type="password"
                    placeholder="Kosongkan jika tidak mengganti key"
                    value={newApiKey}
                    onChange={(e) => setNewApiKey(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                  />
                </label>

                <label className="block font-medium text-[#1F3A2B]">
                  Kategori Merchant BI (Aturan MDR)
                  <select
                    value={pg.merchant_tier}
                    onChange={(e) =>
                      setPg({
                        ...pg,
                        merchant_tier: e.target.value as
                          | "micro"
                          | "small_medium_large",
                      })
                    }
                    className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-medium text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                  >
                    <option value="micro">
                      Usaha Mikro — Bebas MDR ≤ Rp500.000 (di atasnya 0,3%)
                    </option>
                    <option value="small_medium_large">
                      Usaha Kecil/Menengah/Besar — Bebas MDR ≤ Rp100.000 (0,7%)
                    </option>
                  </select>
                </label>

                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="inline-flex items-center gap-2 font-medium text-[#1F3A2B]">
                    <input
                      type="checkbox"
                      checked={pg.qris_enabled}
                      onChange={(e) =>
                        setPg({ ...pg, qris_enabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-[#5D9668]"
                    />
                    Aktifkan QRIS Dinamis
                  </label>
                  <label className="inline-flex items-center gap-2 font-medium text-[#1F3A2B]">
                    <input
                      type="checkbox"
                      checked={pg.cash_enabled}
                      onChange={(e) =>
                        setPg({ ...pg, cash_enabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-[#5D9668]"
                    />
                    Aktifkan Tunai di Kasir
                  </label>
                </div>

                <div className="flex items-center gap-2 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 text-[11px] text-[#5C7265]">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#477A52]" />
                  <span>
                    Verifikasi Webhook HMAC-SHA256 aktif di{" "}
                    <code className="font-mono text-[#1F3A2B]">
                      POST /webhooks/payment
                    </code>
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={savingPg}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5D9668] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {savingPg
                    ? "Menyimpan..."
                    : savedSection === "pg"
                    ? "Konfigurasi Payment Tersimpan"
                    : "Simpan Payment Gateway"}
                </button>
              </div>
            )}
          </form>

          {/* Branch PBJT, Service Charge & Policies */}
          <form
            onSubmit={saveBranchSettings}
            className="rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE7DD]/60 pb-4">
              <div className="flex items-start gap-3">
                <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-[#477A52]" />
                <div>
                  <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                    Pajak PBJT &amp; Aturan Cabang
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5C7265]">
                    Sesuaikan tarif pajak daerah, service charge, dan jam buka per cabang.
                  </p>
                </div>
              </div>
              {multiBranchEnabled ? (
                <select
                  value={selectedBranchId}
                  onChange={(e) => handleSelectBranch(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-semibold text-[#1F3A2B] sm:w-auto"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="rounded-md bg-[#E5F3E7] px-2.5 py-1 text-[11px] font-semibold text-[#1F3A2B]">
                  {branches.find((b) => b.id === selectedBranchId)?.name ||
                    "Outlet Utama"}
                </span>
              )}
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5">
                  <label className="block font-medium text-[#1F3A2B]">
                    Pajak Restoran PBJT (%)
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={25}
                      value={pbjtPct}
                      onChange={(e) => setPbjtPct(Number(e.target.value))}
                      className="tabular-nums mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-white px-3 py-2 font-semibold text-[#1F3A2B]"
                    />
                  </label>
                  <p className="mt-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#5C7265]">
                    Ditanggung Oleh
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPbjtBorneBy("customer")}
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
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
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        pbjtBorneBy === "cafe"
                          ? "border-[#5D9668] bg-[#5D9668] text-white"
                          : "border-[#DCE7DD] bg-white text-[#5C7265]"
                      }`}
                    >
                      Kafe / Owner
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5">
                  <label className="block font-medium text-[#1F3A2B]">
                    Service Charge (%)
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={20}
                      value={servicePct}
                      onChange={(e) => setServicePct(Number(e.target.value))}
                      className="tabular-nums mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-white px-3 py-2 font-semibold text-[#1F3A2B]"
                    />
                  </label>
                  <p className="mt-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#5C7265]">
                    Ditanggung Oleh
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setServiceBorneBy("customer")}
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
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
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        serviceBorneBy === "cafe"
                          ? "border-[#5D9668] bg-[#5D9668] text-white"
                          : "border-[#DCE7DD] bg-white text-[#5C7265]"
                      }`}
                    >
                      Kafe / Owner
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Pricing Simulation */}
              {(() => {
                const sampleBase = 100000;
                const sampleSvc =
                  serviceBorneBy === "cafe"
                    ? 0
                    : Math.floor((sampleBase * servicePct) / 100);
                const samplePbjt =
                  pbjtBorneBy === "cafe"
                    ? 0
                    : Math.floor(((sampleBase + sampleSvc) * pbjtPct) / 100);
                const sampleTotal = sampleBase + sampleSvc + samplePbjt;
                return (
                  <div className="rounded-xl border border-[#DCE7DD] bg-[#E5F3E7]/50 px-3.5 py-3 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#1F3A2B]">
                      <span>Simulasi Pesanan Rp100.000 (Dine-In)</span>
                      <span className="tabular-nums text-sm font-bold text-[#1F3A2B]">
                        Total {formatRp(sampleTotal)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#5C7265]">
                      {pbjtBorneBy === "cafe" && serviceBorneBy === "cafe"
                        ? "Harga Nett — PBJT & Service Charge ditanggung Kafe/Owner."
                        : `Service: ${
                            serviceBorneBy === "cafe"
                              ? "Ditanggung Kafe (Rp0)"
                              : formatRp(sampleSvc)
                          } • PBJT: ${
                            pbjtBorneBy === "cafe"
                              ? "Ditanggung Kafe (Rp0)"
                              : formatRp(samplePbjt)
                          }`}
                    </p>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="font-medium text-[#1F3A2B]">
                  Jam Operasional
                  <input
                    value={openingHours}
                    onChange={(e) => setOpeningHours(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[#1F3A2B]"
                  />
                </label>
                <label className="font-medium text-[#1F3A2B]">
                  Toleransi Telat Booking (Menit)
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={lateMins}
                    onChange={(e) => setLateMins(Number(e.target.value))}
                    className="tabular-nums mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[#1F3A2B]"
                  />
                </label>
              </div>

              {/* Booking Fee & Reservation Mode Configuration */}
              <div className="space-y-3 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#1F3A2B]">
                    Pengaturan Booking Fee Meja (Reservasi Online)
                  </p>
                  <span className="tabular-nums rounded-md bg-[#E5F3E7] px-2 py-0.5 text-[11px] font-bold text-[#477A52]">
                    {bookingFeeAmount === 0
                      ? "Gratis Booking Meja"
                      : formatRp(bookingFeeAmount)}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="font-medium text-[#1F3A2B]">
                    Nominal Booking Fee Meja (Rp)
                    <input
                      type="number"
                      min={0}
                      max={10000000}
                      step={5000}
                      value={bookingFeeAmount}
                      onChange={(e) =>
                        setBookingFeeAmount(Math.max(0, Number(e.target.value)))
                      }
                      className="tabular-nums mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-white px-3 py-2 text-[#1F3A2B]"
                    />
                    <span className="mt-1 block text-[10px] font-normal text-[#5C7265]">
                      Isi 0 jika reservasi meja gratis. Jika pelanggan Pre-Order menu, Booking Fee tetap dijumlahkan secara terpisah.
                    </span>
                  </label>

                  <div className="font-medium text-[#1F3A2B]">
                    Perlakuan Booking Fee saat Check-In
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBookingFeeMode("deposit")}
                        className={`rounded-lg border px-2.5 py-2 text-left text-[11px] font-semibold transition-colors ${
                          bookingFeeMode === "deposit"
                            ? "border-[#5D9668] bg-[#5D9668] text-white"
                            : "border-[#DCE7DD] bg-white text-[#5C7265] hover:bg-[#E5F3E7]"
                        }`}
                      >
                        Saldo Deposit
                      </button>
                      <button
                        type="button"
                        onClick={() => setBookingFeeMode("table_fee")}
                        className={`rounded-lg border px-2.5 py-2 text-left text-[11px] font-semibold transition-colors ${
                          bookingFeeMode === "table_fee"
                            ? "border-[#EE6C4D] bg-[#EE6C4D] text-white"
                            : "border-[#DCE7DD] bg-white text-[#5C7265] hover:bg-[#FEF5D4]"
                        }`}
                      >
                        Biaya Meja Murni
                      </button>
                    </div>
                    <p className="mt-1 text-[10px] font-normal text-[#5C7265]">
                      {bookingFeeMode === "deposit"
                        ? "Booking Fee menjadi saldo deposit meja yang memotong tagihan saat makan di kafe."
                        : "Booking Fee adalah biaya sewa/reservasi meja murni (tidak memotong tagihan menu)."}
                    </p>
                  </div>
                </div>
              </div>

              <label className="block font-medium text-[#1F3A2B]">
                Kebijakan Pengembalian DP Booking
                <textarea
                  rows={2}
                  value={dpPolicy}
                  onChange={(e) => setDpPolicy(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[#1F3A2B]"
                />
              </label>

              <label className="inline-flex items-center gap-2 font-medium text-[#1F3A2B]">
                <input
                  type="checkbox"
                  checked={branchOpen}
                  onChange={(e) => setBranchOpen(e.target.checked)}
                  className="h-4 w-4 accent-[#5D9668]"
                />
                Cabang sedang buka menerima order online &amp; booking
              </label>

              <button
                type="submit"
                disabled={savingBranch}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5D9668] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {savingBranch
                  ? "Menyimpan..."
                  : savedSection === "branch"
                  ? "Pengaturan Cabang Tersimpan"
                  : "Simpan Pengaturan Cabang"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: PROMO & DISPLAY MENU TV                                    */}
      {/* ================================================================= */}
      {activeTab === "promo_tv" && (
        <div className="space-y-6">
          {/* Promo Engine */}
          <section className="rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:p-6">
            <div className="border-b border-[#DCE7DD]/60 pb-4">
              <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                Mesin Promo &amp; Voucher
              </h2>
              <p className="mt-0.5 text-xs text-[#5C7265]">
                Seluruh diskon persen, potongan nominal, dan BOGO divalidasi langsung di server.
              </p>
            </div>

            <div className="mt-5 grid gap-6 lg:grid-cols-12">
              <div className="divide-y divide-[#DCE7DD]/70 lg:col-span-7">
                {promos.length === 0 ? (
                  <p className="py-6 text-xs text-[#5C7265]">
                    Belum ada kode promo aktif.
                  </p>
                ) : (
                  promos.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="rounded bg-[#E5F3E7] px-2 py-0.5 font-mono text-[11px] font-bold text-[#1F3A2B]">
                            {p.code}
                          </code>
                          <span className="font-semibold text-[#1F3A2B]">
                            {p.name}
                          </span>
                        </div>
                        <p className="tabular-nums mt-1 text-[11px] text-[#5C7265]">
                          {p.promo_type.toUpperCase()} •{" "}
                          {p.promo_type === "percent"
                            ? `${p.discount_value}%`
                            : formatRp(p.discount_value)}{" "}
                          • Min. {formatRp(p.min_spend)} • Terpakai{" "}
                          {p.quota_used}/{p.quota_total ?? "∞"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTogglePromo(p.id)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          p.is_active
                            ? "border-[#B8DABF] bg-[#E5F3E7] text-[#477A52]"
                            : "border-[#F3BFC2] bg-[#FCE4E4] text-[#DC2626]"
                        }`}
                      >
                        {p.is_active ? "Aktif" : "Nonaktif"}
                      </button>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleCreatePromo}
                className="space-y-3 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-4 text-xs lg:col-span-5"
              >
                <p className="font-display text-sm font-bold text-[#1F3A2B]">
                  Buat Kode Promo Baru
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    required
                    placeholder="Kode (mis. MATCHA20)"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    className="rounded-lg border border-[#DCE7DD] bg-white px-3 py-2 font-mono font-semibold uppercase text-[#1F3A2B]"
                  />
                  <select
                    value={promoType}
                    onChange={(e) =>
                      setPromoType(
                        e.target.value as "percent" | "fixed" | "bogo"
                      )
                    }
                    className="rounded-lg border border-[#DCE7DD] bg-white px-3 py-2 font-semibold text-[#1F3A2B]"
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
                  className="w-full rounded-lg border border-[#DCE7DD] bg-white px-3 py-2 text-[#1F3A2B]"
                />
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="font-medium text-[#1F3A2B]">
                    Nilai ({promoType === "percent" ? "%" : "Rp"})
                    <input
                      type="number"
                      min={0}
                      value={promoValue}
                      onChange={(e) => setPromoValue(Number(e.target.value))}
                      className="tabular-nums mt-1 w-full rounded-lg border border-[#DCE7DD] bg-white px-3 py-2 text-[#1F3A2B]"
                    />
                  </label>
                  <label className="font-medium text-[#1F3A2B]">
                    Min. Belanja (Rp)
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      value={promoMinSpend}
                      onChange={(e) => setPromoMinSpend(Number(e.target.value))}
                      className="tabular-nums mt-1 w-full rounded-lg border border-[#DCE7DD] bg-white px-3 py-2 text-[#1F3A2B]"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={savingPromo}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#5D9668] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  {savingPromo
                    ? "Menyimpan..."
                    : savedSection === "promo"
                    ? "Promo Diaktifkan"
                    : "Aktifkan Promo"}
                </button>
              </form>
            </div>
          </section>

          {/* Counter Display TV & Video Playlist */}
          <form
            onSubmit={saveAppearanceSettings}
            className="rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE7DD]/60 pb-4">
              <div className="flex items-start gap-3">
                <Monitor className="mt-0.5 h-5 w-5 shrink-0 text-[#477A52]" />
                <div>
                  <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                    Layar Display Menu TV &amp; Video Produk
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5C7265]">
                    Atur interval slide, kepadatan daftar menu, serta playlist video promosi (.mp4 / .webm).
                  </p>
                </div>
              </div>
              <Link
                href="/display"
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]"
              >
                <Monitor className="h-3.5 w-3.5 text-[#477A52]" />
                Buka Display TV
              </Link>
            </div>

            <div className="mt-5 grid gap-5 text-xs lg:grid-cols-12">
              <div className="lg:col-span-6">
                <p className="font-semibold text-[#1F3A2B]">
                  Interval Pergantian Slide (Detik)
                </p>
                <p className="mt-0.5 text-[11px] text-[#5C7265]">
                  Durasi tampilan sebelum layar berpindah otomatis ke halaman menu berikutnya.
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {[4, 6, 8, 10, 15].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setDisplaySeconds(sec)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        displaySeconds === sec
                          ? "bg-[#5D9668] text-white"
                          : "border border-[#DCE7DD] bg-[#FDFCF6] text-[#1F3A2B] hover:bg-[#E5F3E7]"
                      }`}
                    >
                      {sec} dtk
                    </button>
                  ))}
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-1">
                    <span className="text-[11px] text-[#5C7265]">Custom:</span>
                    <input
                      type="number"
                      min={3}
                      max={30}
                      value={displaySeconds}
                      onChange={(e) =>
                        setDisplaySeconds(Number(e.target.value))
                      }
                      className="tabular-nums w-12 bg-transparent text-center font-semibold text-[#1F3A2B] focus:outline-none"
                    />
                    <span className="text-[11px] text-[#5C7265]">dtk</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6">
                <p className="font-semibold text-[#1F3A2B]">
                  Kepadatan Menu per Slide
                </p>
                <p className="mt-0.5 text-[11px] text-[#5C7265]">
                  Menu terbagi otomatis tanpa terpotong pada resolusi TV.
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    { count: 4 as const, label: "4 Menu (Tampilan Besar 2×2)" },
                    { count: 6 as const, label: "6 Menu (Ringkas 2×3)" },
                  ].map((opt) => (
                    <button
                      key={opt.count}
                      type="button"
                      onClick={() => setDisplayPerPage(opt.count)}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        displayPerPage === opt.count
                          ? "border-[#5D9668] bg-[#5D9668] text-white"
                          : "border-[#DCE7DD] bg-[#FDFCF6] text-[#1F3A2B]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Video Product Mode & Upload */}
            <div className="mt-5 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE7DD]/60 pb-3">
                <div className="flex items-center gap-2">
                  <Film className="h-4 w-4 text-[#477A52]" />
                  <h3 className="font-display text-sm font-bold text-[#1F3A2B]">
                    Mode Video Produk &amp; Playlist
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDisplayVideoMuted((m) => !m)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]"
                >
                  {displayVideoMuted ? (
                    <>
                      <VolumeX className="h-3.5 w-3.5 text-[#5C7265]" />
                      Audio TV: Muted (Autoplay Aman)
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5 text-[#477A52]" />
                      Audio TV: Bersuara
                    </>
                  )}
                </button>
              </div>

              <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                {[
                  {
                    id: "menu_only" as const,
                    title: "Menu Saja (Foto)",
                    desc: "Kiri: Foto sorotan menu • Kanan: Daftar harga",
                  },
                  {
                    id: "video_and_menu" as const,
                    title: "Split Video + Menu",
                    desc: "Kiri: Video produk HD loop • Kanan: Daftar harga",
                  },
                  {
                    id: "video_fullscreen" as const,
                    title: "Video Layar Penuh + Menu",
                    desc: "Bergantian video penuh & papan daftar menu",
                  },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setDisplayMode(m.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      displayMode === m.id
                        ? "border-[#5D9668] bg-[#E5F3E7]/60"
                        : "border-[#DCE7DD] bg-white hover:border-[#B8DABF]"
                    }`}
                  >
                    <p className="font-semibold text-[#1F3A2B]">{m.title}</p>
                    <p className="mt-0.5 text-[11px] text-[#5C7265]">
                      {m.desc}
                    </p>
                  </button>
                ))}
              </div>

              <div className="mt-4 rounded-xl border border-[#DCE7DD] bg-white p-3.5">
                <p className="font-semibold text-[#1F3A2B]">
                  Tambah Video Produk (.mp4 / .webm)
                </p>
                <div className="mt-2.5 grid gap-2.5 sm:grid-cols-12">
                  <div className="flex flex-wrap gap-2 sm:col-span-12">
                    <input
                      value={newVidUrl}
                      onChange={(e) => setNewVidUrl(e.target.value)}
                      placeholder="URL video .mp4 / .webm atau unggah dari komputer..."
                      className="min-w-0 flex-1 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs text-[#1F3A2B]"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]">
                      <Upload className="h-3.5 w-3.5 text-[#477A52]" />
                      {uploadingVideo ? "Mengunggah..." : "Unggah Video"}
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
                    placeholder="Judul produk (mis. Kopi Susu Warga)"
                    className="rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[#1F3A2B] sm:col-span-4"
                  />
                  <input
                    value={newVidSubtitle}
                    onChange={(e) => setNewVidSubtitle(e.target.value)}
                    placeholder="Deskripsi singkat produk"
                    className="rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[#1F3A2B] sm:col-span-4"
                  />
                  <input
                    value={newVidPrice}
                    onChange={(e) => setNewVidPrice(e.target.value)}
                    placeholder="Harga (Rp28.000)"
                    className="rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[#1F3A2B] sm:col-span-2"
                  />
                  <input
                    value={newVidBadge}
                    onChange={(e) => setNewVidBadge(e.target.value)}
                    placeholder="Label badge"
                    className="rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[#1F3A2B] sm:col-span-2"
                  />
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddVideoToPlaylist}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah ke Playlist
                  </button>
                </div>
              </div>

              {displayVideos.length > 0 && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {displayVideos.map((vid, idx) => (
                    <div
                      key={vid.id}
                      className={`flex flex-col overflow-hidden rounded-xl border bg-white ${
                        vid.is_active
                          ? "border-[#DCE7DD]"
                          : "border-[#DCE7DD] opacity-60"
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
                        <span className="absolute left-2 top-2 rounded bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                          #{idx + 1} • {vid.badge_text}
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-3">
                        <div>
                          <p className="line-clamp-1 font-semibold text-[#1F3A2B]">
                            {vid.title}
                          </p>
                          <p className="line-clamp-1 text-[11px] text-[#5C7265]">
                            {vid.subtitle}
                          </p>
                          {vid.price_label && (
                            <p className="mt-0.5 font-semibold text-[#477A52]">
                              {vid.price_label}
                            </p>
                          )}
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#DCE7DD]/60 pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDisplayVideos((prev) =>
                                prev.map((v) =>
                                  v.id === vid.id
                                    ? { ...v, is_active: !v.is_active }
                                    : v
                                )
                              )
                            }
                            className={`rounded px-2 py-1 text-[10px] font-semibold ${
                              vid.is_active
                                ? "bg-[#E5F3E7] text-[#477A52]"
                                : "bg-[#FDFCF6] text-[#5C7265]"
                            }`}
                          >
                            {vid.is_active ? "Tayang" : "Dijeda"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDisplayVideos((prev) =>
                                prev.filter((v) => v.id !== vid.id)
                              )
                            }
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold text-[#DC2626] hover:bg-[#FCE4E4]"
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

            <div className="mt-5 flex justify-end border-t border-[#DCE7DD]/60 pt-4">
              <button
                type="submit"
                disabled={savingAppearance}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5D9668] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-50 sm:w-auto"
              >
                <CheckCircle2 className="h-4 w-4" />
                {savingAppearance
                  ? "Menyimpan..."
                  : savedSection === "appearance"
                  ? "Pengaturan Display TV Tersimpan"
                  : "Simpan Pengaturan Display TV"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 5: KEAMANAN AKUN & KUNCI JARINGAN LOKAL                       */}
      {/* ================================================================= */}
      {activeTab === "security" && (
        <div className="space-y-6">
          {/* Credentials */}
          <form
            onSubmit={handleChangeCredentials}
            className="rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE7DD]/60 pb-4">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#477A52]" />
                <div>
                  <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                    Kata Sandi &amp; PIN Otorisasi
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5C7265]">
                    Perbarui sandi &amp; PIN 4–6 digit akun Anda (
                    {session.user.email}) sebelum beroperasi online.
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[#E5F3E7] px-2.5 py-1 text-[11px] font-semibold text-[#1F3A2B]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#477A52]" />
                Salted Hash &amp; Anti Brute-Force
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3.5 text-xs md:grid-cols-3">
              <label className="font-medium text-[#1F3A2B]">
                Kata Sandi Saat Ini *
                <input
                  required
                  type="password"
                  placeholder="Masukkan sandi saat ini"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[#1F3A2B]"
                />
              </label>
              <label className="font-medium text-[#1F3A2B]">
                Kata Sandi Baru (Min. 8 karakter)
                <input
                  type="password"
                  minLength={8}
                  placeholder="Kosongkan jika tidak diganti"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[#1F3A2B]"
                />
              </label>
              <label className="font-medium text-[#1F3A2B]">
                PIN Otorisasi Baru (4–6 digit)
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Kosongkan jika tidak diganti"
                  value={newPin}
                  onChange={(e) =>
                    setNewPin(e.target.value.replace(/\D/g, ""))
                  }
                  className="tabular-nums mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-mono text-[#1F3A2B]"
                />
              </label>
            </div>

            <div className="mt-5 flex flex-col gap-3 border-t border-[#DCE7DD]/60 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] text-[#5C7265]">
                Seluruh perubahan dicatat di Audit Log. Login salah lebih dari 5 kali diblokir otomatis 5 menit.
              </p>
              <button
                type="submit"
                disabled={savingSecurity}
                className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#5D9668] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-60 sm:w-auto"
              >
                <KeyRound className="h-4 w-4" />
                {savingSecurity
                  ? "Memperbarui..."
                  : savedSection === "security"
                  ? "Sandi & PIN Diperbarui"
                  : "Perbarui Sandi / PIN"}
              </button>
            </div>
          </form>

          {/* Network Security */}
          <form
            onSubmit={saveNetworkSecurity}
            className="rounded-2xl border border-[#DCE7DD] bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE7DD]/60 pb-4">
              <div className="flex items-start gap-3">
                <Wifi className="mt-0.5 h-5 w-5 shrink-0 text-[#477A52]" />
                <div>
                  <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                    Kunci Jaringan Lokal POS &amp; Dapur (KDS)
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5C7265]">
                    Website publik &amp; booking tetap terbuka, sementara Kasir &amp; Dapur dibatasi khusus Wi-Fi lokal atau perangkat terdaftar.
                  </p>
                </div>
              </div>
              <Link
                href="/dashboard/users"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]"
              >
                <Users className="h-3.5 w-3.5 text-[#477A52]" />
                Kelola User Staf
              </Link>
            </div>

            <div className="mt-4 grid gap-4 text-xs lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-7">
                <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5">
                  <div>
                    <p className="font-semibold text-[#1F3A2B]">
                      Kunci API Kasir (POS) &amp; Dapur (KDS) Khusus Jaringan Lokal
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#5C7265]">
                      Mengizinkan hanya localhost (<code>127.0.0.1</code>), LAN/Wi-Fi internal (<code>192.168.x.x</code>, <code>10.x.x.x</code>), VPN Tailscale (<code>100.64.x.x</code>), dan perangkat yang sudah dipairing.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localOnlyPosKds}
                    onChange={(e) => setLocalOnlyPosKds(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#5D9668]"
                  />
                </label>

                <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5">
                  <div>
                    <p className="font-semibold text-[#1F3A2B]">
                      Opsional: Kunci Panel Dashboard Owner hanya di Jaringan Lokal
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#5C7265]">
                      Biarkan nonaktif jika Owner tetap ingin memantau omzet dan laporan dari luar kafe.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={blockDashboardPublic}
                    onChange={(e) => setBlockDashboardPublic(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#5D9668]"
                  />
                </label>
              </div>

              <div className="lg:col-span-5">
                <label className="block font-medium text-[#1F3A2B]">
                  Whitelist IP Tambahan (Opsional, 1 IP per baris)
                  <textarea
                    rows={4}
                    value={allowedIpsText}
                    onChange={(e) => setAllowedIpsText(e.target.value)}
                    placeholder={"Contoh IP Static Wi-Fi Kafe:\n103.120.45.10\n100.64."}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] p-3 font-mono text-xs text-[#1F3A2B]"
                  />
                </label>
                <button
                  type="submit"
                  disabled={savingNetSec}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5D9668] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-60"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {savingNetSec
                    ? "Menyimpan..."
                    : savedSection === "netsec"
                    ? "Kunci Jaringan Tersimpan"
                    : "Simpan Kunci Jaringan"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
