"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Croissant,
  Flame,
  LayoutDashboard,
  LogOut,
  Maximize2,
  Minimize2,
  PackageX,
  Printer,
  Search,
  Sparkles,
  Utensils,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import {
  apiFetch,
  authFetch,
  BRANCH_KEMANG_ID,
  DEFAULT_CAFE_SLUG,
  formatElapsed,
  getWsBase,
} from "@/lib/api";
import type {
  KitchenStation,
  Order,
  OrderItem,
  OrderStatus,
  PublicMenuItem,
} from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DeviceGate } from "@/components/DeviceGate";
import { CafeBrandLogo } from "@/components/CafeBrandLogo";
import { useCafeBrand } from "@/lib/brand";

export default function KitchenDisplaySystemPage() {
  return (
    <DeviceGate requiredScope="kds" areaLabel="Layar Dapur (KDS)">
      <StaffGuard
        allowedRoles={["kitchen", "branch_manager", "owner"]}
        areaName="Layar Dapur (KDS)"
      >
        {(session, logout) => (
          <KitchenDisplayContent
            staffName={session.user.full_name}
            canOpenDashboard={
              session.user.role === "owner" ||
              session.user.role === "branch_manager" ||
              session.user.role === "super_admin"
            }
            onLogout={logout}
          />
        )}
      </StaffGuard>
    </DeviceGate>
  );
}

function StationBadge({ station }: { station: KitchenStation }) {
  if (station === "bar") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#E5F3E7]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#B8DABF]">
        <Coffee className="h-3 w-3" />
        BAR
      </span>
    );
  }
  if (station === "pastry") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FEF5D4]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#FEF5D4]">
        <Croissant className="h-3 w-3" />
        PASTRY
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EE6C4D]/20 px-2 py-0.5 text-[10px] font-extrabold text-[#FDBA74]">
      <Utensils className="h-3 w-3" />
      DAPUR
    </span>
  );
}

function KitchenDisplayContent({
  staffName,
  canOpenDashboard,
  onLogout,
}: {
  staffName: string;
  canOpenDashboard: boolean;
  onLogout: () => void;
}) {
  const brand = useCafeBrand();
  const [orders, setOrders] = useState<Order[]>([]);
  const [menuItems, setMenuItems] = useState<PublicMenuItem[]>([]);
  const [stockDrawerOpen, setStockDrawerOpen] = useState(false);
  const [stockSearch, setStockSearch] = useState("");
  const [togglingMenuId, setTogglingMenuId] = useState<string | null>(null);
  const [station, setStation] = useState<"all" | KitchenStation>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus>("all");
  const [selectedRecipeItem, setSelectedRecipeItem] = useState<OrderItem | null>(null);
  const [recipeExpanded, setRecipeExpanded] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
    };
  }, []);

  async function toggleFullscreen() {
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        }
      } else if (doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // ignore if browser blocks fullscreen
    }
  }

  const loadOrders = useCallback(async () => {
    try {
      const [data, menuRes] = await Promise.all([
        authFetch<Order[]>(`/branches/${BRANCH_KEMANG_ID}/orders`),
        apiFetch<{ items: PublicMenuItem[] }>(
          `/public/${DEFAULT_CAFE_SLUG}/purwakarta/menu`
        ).catch(() => ({ items: [] })),
      ]);
      setOrders(data);
      if (menuRes.items.length > 0) setMenuItems(menuRes.items);
      setSelectedRecipeItem((prev) => {
        if (prev) return prev;
        const firstActive = data.find(
          (o) => o.status !== "served" && o.status !== "cancelled"
        );
        return firstActive?.items[0] || data[0]?.items[0] || null;
      });
    } catch {
      // ignore
    }
  }, []);

  async function toggleMenu86(item: PublicMenuItem) {
    setTogglingMenuId(item.id);
    try {
      await authFetch(`/menus/${item.id}/availability`, {
        method: "PATCH",
        body: JSON.stringify({
          branch_id: BRANCH_KEMANG_ID,
          is_available: !item.is_available,
        }),
      });
      await loadOrders();
    } catch {
      // ignore
    } finally {
      setTogglingMenuId(null);
    }
  }

  const outOfStockCount = useMemo(
    () => menuItems.filter((m) => !m.is_available).length,
    [menuItems]
  );
  const lowStockCount = useMemo(
    () =>
      menuItems.filter(
        (m) =>
          m.is_available &&
          m.stock_portion !== null &&
          m.stock_portion !== undefined &&
          m.stock_portion <= 5
      ).length,
    [menuItems]
  );
  const filteredStockMenus = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return menuItems
      .filter((m) => (station === "all" ? true : m.station === station))
      .filter((m) => !q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q))
      .sort((a, b) => Number(a.is_available) - Number(b.is_available));
  }, [menuItems, station, stockSearch]);

  useEffect(() => {
    loadOrders();
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [loadOrders]);

  useEffect(() => {
    const ws = new WebSocket(`${getWsBase()}/ws/branches/${BRANCH_KEMANG_ID}`);
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onmessage = () => loadOrders();
    return () => ws.close();
  }, [loadOrders]);

  const nonServedOrders = useMemo(
    () => orders.filter((o) => o.status !== "cancelled" && o.status !== "served"),
    [orders]
  );

  const countReceived = useMemo(
    () => nonServedOrders.filter((o) => o.status === "received").length,
    [nonServedOrders]
  );
  const countPreparing = useMemo(
    () => nonServedOrders.filter((o) => o.status === "preparing").length,
    [nonServedOrders]
  );
  const countReady = useMemo(
    () => nonServedOrders.filter((o) => o.status === "ready").length,
    [nonServedOrders]
  );

  const activeOrders = useMemo(() => {
    return nonServedOrders
      .filter((o) => (statusFilter === "all" ? true : o.status === statusFilter))
      .filter((o) =>
        station === "all" ? true : o.items.some((i) => i.station === station)
      );
  }, [nonServedOrders, station, statusFilter]);

  async function advanceOrderStatus(order: Order) {
    const nextMap: Record<OrderStatus, OrderStatus> = {
      received: "preparing",
      preparing: "ready",
      ready: "served",
      served: "served",
      cancelled: "cancelled",
      refunded: "refunded",
    };
    try {
      await authFetch(`/orders/${order.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextMap[order.status] }),
      });
      await loadOrders();
    } catch {
      // ignore
    }
  }

  const clockStr = new Date(nowMs).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const stationTitle =
    station === "bar"
      ? "BARISTA & MATCHA BAR"
      : station === "hot_kitchen"
      ? "DAPUR PANAS"
      : station === "pastry"
      ? "PASTRY & BAKERY"
      : "LAYAR DAPUR & BAR (KDS)";

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#13261C] text-[#FDFCF6] lg:h-screen lg:overflow-hidden">
      {/* Compact Dark-Matcha KDS Command Header (non-overlapping flex child) */}
      <header className="shrink-0 z-30 border-b border-[#2F5740] bg-gradient-to-r from-[#1D3B2B] via-[#264D38] to-[#1D3B2B] px-3.5 py-2.5 text-white shadow-lg sm:px-5">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2.5">
          {/* Left: Brand & Live Counters */}
          <div className="flex items-center gap-3">
            {brand.logo_url ? (
              <CafeBrandLogo logoUrl={brand.logo_url} cafeName={brand.name} size="sm" />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#5D9668] to-[#477A52] text-white shadow-md ring-2 ring-[#B8DABF]/30">
                <ChefHat className="h-5 w-5" />
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-base font-extrabold tracking-tight sm:text-lg">
                  {stationTitle}
                </h1>
                <span className="rounded-full bg-[#FEF5D4] px-2 py-0.5 text-[10px] font-extrabold text-[#1F3A2B]">
                  {brand.name}
                </span>
                <span className="hidden items-center gap-1 rounded-full bg-[#EE6C4D]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#FCA5A5] sm:inline-flex">
                  <Bell className="h-3 w-3" />
                  Baru: {countReceived}
                </span>
                <span className="hidden items-center gap-1 rounded-full bg-[#FEF5D4]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#FEF5D4] sm:inline-flex">
                  <Flame className="h-3 w-3" />
                  Dimasak: {countPreparing}
                </span>
                <span className="hidden items-center gap-1 rounded-full bg-[#5D9668]/30 px-2 py-0.5 text-[10px] font-extrabold text-[#B8DABF] sm:inline-flex">
                  <CheckCircle2 className="h-3 w-3" />
                  Siap: {countReady}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Quick 86 Stock Toggle, Live Clock, Staff & Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStockDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F5DF98]/40 bg-[#FEF5D4]/15 px-2.5 py-1.5 text-xs font-extrabold text-[#FEF5D4] transition hover:bg-[#FEF5D4] hover:text-[#1F3A2B]"
            >
              <PackageX className="h-3.5 w-3.5" />
              Stok Menu (86)
              {(outOfStockCount > 0 || lowStockCount > 0) && (
                <span className="rounded-full bg-[#EE6C4D] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                  {outOfStockCount + lowStockCount}
                </span>
              )}
            </button>
            {canOpenDashboard && (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-extrabold text-white transition hover:bg-white/20"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Dashboard
              </Link>
            )}
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? "Keluar dari Layar Penuh (Esc)" : "Tampilkan Layar Penuh (Fullscreen)"}
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-extrabold transition ${
                isFullscreen
                  ? "border border-[#F5DF98]/50 bg-[#FEF5D4] text-[#1F3A2B] hover:opacity-90"
                  : "bg-[#EE6C4D] text-white shadow-xs hover:bg-[#DC5A3B]"
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {isFullscreen ? "Keluar Full" : "Layar Penuh"}
              </span>
            </button>
            <div className="tabular-nums flex items-center gap-1.5 rounded-xl border border-[#3B6B4F] bg-[#13261C] px-2.5 py-1.5 text-xs font-extrabold text-[#FEF5D4]">
              <Clock className="h-3.5 w-3.5 text-[#EE6C4D]" />
              {clockStr}
            </div>
            <span className="hidden text-xs font-bold text-[#B8DABF] md:inline">
              {staffName}
            </span>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FCE4E4] px-2.5 py-1.5 text-xs font-extrabold text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>

        {/* Row 2: Slim Station & Status Filter Bar */}
        <div className="mx-auto mt-2 flex max-w-[1680px] flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex max-w-full overflow-x-auto rounded-xl border border-[#3B6B4F] bg-[#13261C]/80 p-0.5 text-[11px] font-extrabold">
              {[
                { id: "all", label: "Semua Stasiun" },
                { id: "bar", label: "Barista & Bar" },
                { id: "hot_kitchen", label: "Dapur Panas" },
                { id: "pastry", label: "Pastry" },
              ].map((st) => (
                <button
                  key={st.id}
                  onClick={() => setStation(st.id as "all" | KitchenStation)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 transition ${
                    station === st.id
                      ? "bg-[#EE6C4D] text-white shadow-sm"
                      : "text-[#B8DABF] hover:text-white"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex max-w-full overflow-x-auto rounded-xl border border-[#3B6B4F] bg-[#13261C]/80 p-0.5 text-[11px] font-extrabold">
              {[
                { id: "all", label: "Semua" },
                { id: "received", label: `Baru (${countReceived})` },
                { id: "preparing", label: `Dimasak (${countPreparing})` },
                { id: "ready", label: `Siap (${countReady})` },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setStatusFilter(s.id as "all" | OrderStatus)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 transition ${
                    statusFilter === s.id
                      ? "bg-[#FEF5D4] text-[#1F3A2B] shadow-sm"
                      : "text-[#B8DABF] hover:text-white"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="hidden items-center gap-2 text-[11px] font-extrabold sm:flex">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                wsConnected
                  ? "bg-[#E5F3E7] text-[#2F855A]"
                  : "bg-[#FEF5D4] text-[#92400E]"
              }`}
            >
              {wsConnected ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              POS Live: {wsConnected ? "Terhubung" : "Menyambung"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#2F5740] bg-[#1B3527] px-2.5 py-1 text-[#E5F3E7]">
              <Printer className="h-3 w-3 text-[#FEF5D4]" />
              Printer: Siap
            </span>
          </div>
        </div>
      </header>

      {/* Main Ticket Grid — Scrolls cleanly ABOVE the bottom recipe bar (never overlapped!) */}
      <main className="mx-auto w-full max-w-[1680px] flex-1 min-h-0 overflow-y-auto p-3.5 pb-6 sm:p-5">
        {activeOrders.length === 0 ? (
          <div className="flex h-[58vh] flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#346147] bg-[#1B3527]/70 p-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[#5D9668]/20 text-[#B8DABF] ring-2 ring-[#5D9668]/40">
              <Sparkles className="h-8 w-8" />
            </div>
            <h2 className="font-display mt-4 text-2xl font-extrabold text-white">
              Semua Antrean Selesai!
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-[#B8DABF]">
              Dapur &amp; Bar sedang santai. Tiket pesanan baru dari Kasir POS maupun QR Meja akan muncul otomatis dengan suara/indikator real-time.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {activeOrders.map((order) => {
              const elapsed = formatElapsed(order.created_at, nowMs);
              const isLate = elapsed.minutes >= 12;
              const isWarning = elapsed.minutes >= 7 && !isLate;

              const topStripeClass = isLate
                ? "bg-gradient-to-r from-[#DC2626] to-[#EE6C4D]"
                : order.status === "ready"
                ? "bg-gradient-to-r from-[#2F855A] to-[#5D9668]"
                : order.status === "preparing"
                ? "bg-gradient-to-r from-[#D97706] to-[#F59E0B]"
                : "bg-gradient-to-r from-[#EE6C4D] to-[#F59E0B]";

              const cardBorderClass = isLate
                ? "border-[#EE6C4D] ring-2 ring-[#EE6C4D]/35"
                : order.status === "ready"
                ? "border-[#5D9668]"
                : isWarning
                ? "border-[#F5DF98]"
                : "border-[#2F5740]";

              const statusLabel =
                order.status === "received"
                  ? "BARU MASUK"
                  : order.status === "preparing"
                  ? "SEDANG DIBUAT"
                  : "SIAP ANTAR";

              const actionBtn =
                order.status === "received"
                  ? {
                      label: "🔥 MULAI MASAK / RACIK",
                      cls: "bg-gradient-to-r from-[#EE6C4D] to-[#DC5A3B] text-white shadow-md shadow-[#EE6C4D]/25 hover:brightness-105",
                    }
                  : order.status === "preparing"
                  ? {
                      label: "✅ TANDAI SIAP ANTAR",
                      cls: "bg-gradient-to-r from-[#5D9668] to-[#477A52] text-white shadow-md shadow-[#5D9668]/25 hover:brightness-105",
                    }
                  : {
                      label: "🍽️ SUDAH DIANTAR KE MEJA",
                      cls: "bg-[#E3F0FB] text-[#1E40AF] hover:bg-white",
                    };

              return (
                <article
                  key={order.id}
                  className={`flex flex-col overflow-hidden rounded-3xl border-2 bg-[#1B3527] shadow-xl transition hover:border-[#B8DABF]/70 ${cardBorderClass}`}
                >
                  {/* Colored Priority Top Bar */}
                  <div className={`h-2 w-full ${topStripeClass}`} />

                  {/* Ticket Header */}
                  <div className="flex items-start justify-between gap-2 border-b border-[#2F5740] bg-[#21402F] px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display truncate text-lg font-extrabold text-white">
                          {order.table_label || "Takeaway"}
                        </span>
                        <span className="rounded-full bg-[#FEF5D4] px-2.5 py-0.5 text-[10px] font-extrabold text-[#1F3A2B]">
                          {order.order_number}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-wider">
                        <span className="text-[#B8DABF]">
                          {order.order_type === "takeaway"
                            ? "Take Away"
                            : order.order_type === "booking_preorder"
                            ? "Pre-Order"
                            : "Dine-In"}
                        </span>
                        <span className="text-[#477A52]">•</span>
                        <span
                          className={
                            order.status === "ready"
                              ? "text-[#86EFAC]"
                              : order.status === "preparing"
                              ? "text-[#FEF5D4]"
                              : "text-[#FCA5A5]"
                          }
                        >
                          {statusLabel}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`tabular-nums flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-sm font-extrabold shadow-xs ${
                        isLate
                          ? "animate-pulse bg-[#DC2626] text-white"
                          : isWarning
                          ? "bg-[#FEF5D4] text-[#92400E]"
                          : "bg-[#13261C] text-[#B8DABF]"
                      }`}
                    >
                      {isLate && <Flame className="h-4 w-4" />}
                      {elapsed.label}
                    </div>
                  </div>

                  {/* Ticket Items List */}
                  <div className="flex-1 space-y-2.5 p-3.5">
                    {order.items
                      .filter((it) => station === "all" || it.station === station)
                      .map((item) => {
                        const isSelected = selectedRecipeItem?.id === item.id;
                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              setSelectedRecipeItem(item);
                              setRecipeExpanded(true);
                            }}
                            className={`cursor-pointer rounded-2xl border p-3 transition ${
                              isSelected
                                ? "border-[#FEF5D4] bg-[#13261C] ring-1 ring-[#FEF5D4]/40"
                                : "border-[#2F5740] bg-[#13261C]/70 hover:border-[#5D9668]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-extrabold leading-snug text-white">
                                <span className="tabular-nums mr-2 inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-[#FEF5D4] px-1.5 text-xs font-extrabold text-[#1F3A2B]">
                                  {item.quantity}×
                                </span>
                                {item.menu_name}
                              </p>
                              <StationBadge station={item.station} />
                            </div>

                            {item.selected_variants.length > 0 && (
                              <p className="mt-1.5 pl-8 text-xs font-semibold text-[#B8DABF]">
                                {item.selected_variants.join(" • ")}
                              </p>
                            )}

                            {item.allergy_note && (
                              <div className="mt-2 flex items-start gap-1.5 rounded-xl border border-[#EE6C4D]/40 bg-[#FCE4E4] px-2.5 py-1.5 text-xs font-extrabold text-[#DC2626]">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>Catatan: {item.allergy_note}</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>

                  {/* Action Button */}
                  <div className="border-t border-[#2F5740] bg-[#172E22] p-3">
                    <button
                      onClick={() => advanceOrderStatus(order)}
                      className={`w-full rounded-2xl py-3 text-xs font-extrabold tracking-wider transition ${actionBtn.cls}`}
                    >
                      {actionBtn.label}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Non-overlapping Collapsible Standard Recipe Bar (sits cleanly below scrollable main!) */}
      <footer className="shrink-0 border-t border-[#2F5740] bg-[#0E1E16] px-4 py-2 sm:px-5">
        <div className="mx-auto max-w-[1680px]">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setRecipeExpanded((v) => !v)}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#5D9668] to-[#477A52] text-white">
                <BookOpen className="h-3.5 w-3.5" />
              </div>
              <p className="truncate text-[11px] font-extrabold uppercase tracking-wider text-[#FEF5D4]">
                Standar Resep —{" "}
                <span className="text-white">
                  {selectedRecipeItem?.menu_name || "Ketuk item pada tiket untuk melihat gramasi"}
                </span>
              </p>
              {!recipeExpanded && selectedRecipeItem && (
                <span className="hidden truncate text-xs font-medium text-[#B8DABF] xl:inline">
                  •{" "}
                  {selectedRecipeItem.recipe_specs
                    .map((r) => `${r.ingredient_name} ${r.quantity}${r.unit}`)
                    .join(" · ") || selectedRecipeItem.recipe_steps[0] || ""}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setRecipeExpanded((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#2F5740] bg-[#1B3527] px-2.5 py-1 text-[11px] font-extrabold text-[#FEF5D4] hover:bg-[#264D38]"
            >
              {recipeExpanded ? (
                <>
                  Tutup Detail
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Lihat Resep
                  <ChevronUp className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>

          {recipeExpanded && (
            <div className="mt-2 rounded-xl border border-[#2F5740] bg-[#13261C] px-3.5 py-2.5 text-xs leading-relaxed text-[#E5F3E7]">
              {selectedRecipeItem ? (
                <p>
                  {selectedRecipeItem.recipe_specs.length > 0 && (
                    <strong className="mr-3 text-[#86EFAC]">
                      Takaran:{" "}
                      {selectedRecipeItem.recipe_specs
                        .map((r) => `${r.ingredient_name} ${r.quantity}${r.unit}`)
                        .join(" · ")}
                    </strong>
                  )}
                  <span>Langkah: {selectedRecipeItem.recipe_steps.join(" → ")}</span>
                </p>
              ) : (
                <p className="text-[#B8DABF]">
                  Ketuk salah satu item menu pada kartu pesanan di atas untuk melihat panduan resep &amp; gramasi.
                </p>
              )}
            </div>
          )}
        </div>
      </footer>

      {/* Quick 1-Click 86 / Out-of-Stock Kitchen Drawer (syncs instantly to POS, QR Meja & Display TV!) */}
      {stockDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col border-l border-[#2F5740] bg-[#13261C] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2F5740] bg-[#1D3B2B] px-5 py-4">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#FEF5D4]">
                  Kontrol Cepat Stok Menu (86)
                </h2>
                <p className="text-[11px] text-[#B8DABF]">
                  Matikan menu habis dari dapur → langsung terkunci di POS Kasir, QR Meja &amp; TV!
                </p>
              </div>
              <button
                onClick={() => setStockDrawerOpen(false)}
                className="rounded-xl p-1.5 text-[#B8DABF] hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-[#2F5740] p-3.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#B8DABF]" />
                <input
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Cari menu yang habis / menipis..."
                  className="w-full rounded-xl border border-[#3B6B4F] bg-[#1B3527] py-2 pl-9 pr-3 text-xs font-semibold text-white placeholder:text-[#86A894] focus:border-[#FEF5D4] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-3.5">
              {filteredStockMenus.map((m) => {
                const isLow =
                  m.is_available &&
                  m.stock_portion !== null &&
                  m.stock_portion !== undefined &&
                  m.stock_portion <= 5;
                return (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
                      !m.is_available
                        ? "border-[#EE6C4D]/50 bg-[#2C1A18]"
                        : isLow
                        ? "border-[#F5DF98]/60 bg-[#2A281A]"
                        : "border-[#2F5740] bg-[#1B3527]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-extrabold text-white">
                        {m.name}
                      </p>
                      <p className="mt-0.5 text-[10px] font-bold text-[#B8DABF]">
                        {m.category} •{" "}
                        {!m.is_available ? (
                          <span className="text-[#FCA5A5]">HABIS (86)</span>
                        ) : isLow ? (
                          <span className="text-[#FEF5D4]">
                            ⚠️ Menipis (Sisa {m.stock_portion} porsi)
                          </span>
                        ) : (
                          <span>
                            Tersedia ({m.stock_portion ?? "∞"} porsi)
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      disabled={togglingMenuId === m.id}
                      onClick={() => toggleMenu86(m)}
                      className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition disabled:opacity-50 ${
                        m.is_available
                          ? "bg-[#EE6C4D] text-white hover:bg-[#DC5A3B]"
                          : "bg-[#5D9668] text-white hover:bg-[#477A52]"
                      }`}
                    >
                      {togglingMenuId === m.id
                        ? "..."
                        : m.is_available
                        ? "Tandai Habis"
                        : "Aktifkan Lagi"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
