"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CheckCircle2,
  ChefHat,
  Clock,
  Coffee,
  Croissant,
  Flame,
  LayoutDashboard,
  LogOut,
  Printer,
  Sparkles,
  Utensils,
  Wifi,
  WifiOff,
} from "lucide-react";
import { apiFetch, BRANCH_KEMANG_ID, formatElapsed, WS_BASE } from "@/lib/api";
import type { KitchenStation, Order, OrderItem, OrderStatus } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";

export default function KitchenDisplaySystemPage() {
  return (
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
  const [orders, setOrders] = useState<Order[]>([]);
  const [station, setStation] = useState<"all" | KitchenStation>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus>("all");
  const [selectedRecipeItem, setSelectedRecipeItem] = useState<OrderItem | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadOrders = useCallback(async () => {
    try {
      const data = await apiFetch<Order[]>(`/branches/${BRANCH_KEMANG_ID}/orders`);
      setOrders(data);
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

  useEffect(() => {
    loadOrders();
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [loadOrders]);

  useEffect(() => {
    const ws = new WebSocket(`${WS_BASE}/ws/branches/${BRANCH_KEMANG_ID}`);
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
      await apiFetch(`/orders/${order.id}/status`, {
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
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#13261C] text-[#FDFCF6]">
      {/* Elevated Dark-Matcha KDS Command Header */}
      <header className="sticky top-0 z-30 border-b border-[#2F5740] bg-gradient-to-r from-[#1D3B2B] via-[#264D38] to-[#1D3B2B] px-4 py-3 text-white shadow-lg backdrop-blur-md sm:px-6">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3">
          {/* Left: Brand & Live Counters */}
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#5D9668] to-[#477A52] text-white shadow-md ring-2 ring-[#B8DABF]/30">
              <ChefHat className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg font-extrabold tracking-tight sm:text-xl">
                  {stationTitle}
                </h1>
                <span className="rounded-full bg-[#FEF5D4] px-2.5 py-0.5 text-[10px] font-extrabold text-[#1F3A2B]">
                  Pendopo Coffee
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EE6C4D]/20 px-2 py-0.5 text-[#FCA5A5]">
                  <Bell className="h-3 w-3" />
                  Baru: {countReceived}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF5D4]/15 px-2 py-0.5 text-[#FEF5D4]">
                  <Flame className="h-3 w-3" />
                  Dimasak: {countPreparing}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#5D9668]/30 px-2 py-0.5 text-[#B8DABF]">
                  <CheckCircle2 className="h-3 w-3" />
                  Siap Antar: {countReady}
                </span>
              </div>
            </div>
          </div>

          {/* Center: Station & Status Filter Pills */}
          <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto">
            <div className="flex max-w-full overflow-x-auto rounded-2xl border border-[#3B6B4F] bg-[#13261C]/80 p-1 text-xs font-extrabold">
              {[
                { id: "all", label: "Semua Stasiun" },
                { id: "bar", label: "Barista & Bar" },
                { id: "hot_kitchen", label: "Dapur Panas" },
                { id: "pastry", label: "Pastry" },
              ].map((st) => (
                <button
                  key={st.id}
                  onClick={() => setStation(st.id as "all" | KitchenStation)}
                  className={`shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 transition ${
                    station === st.id
                      ? "bg-[#EE6C4D] text-white shadow-sm"
                      : "text-[#B8DABF] hover:text-white"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex max-w-full overflow-x-auto rounded-2xl border border-[#3B6B4F] bg-[#13261C]/80 p-1 text-xs font-extrabold">
              {[
                { id: "all", label: "Semua" },
                { id: "received", label: `Baru (${countReceived})` },
                { id: "preparing", label: `Dimasak (${countPreparing})` },
                { id: "ready", label: `Siap (${countReady})` },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setStatusFilter(s.id as "all" | OrderStatus)}
                  className={`shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 transition ${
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

          {/* Right: Live Clock, Staff & Controls */}
          <div className="flex items-center gap-2">
            {canOpenDashboard && (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-white/20"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Dashboard
              </Link>
            )}
            <div className="tabular-nums flex items-center gap-1.5 rounded-xl border border-[#3B6B4F] bg-[#13261C] px-3 py-2 text-sm font-extrabold text-[#FEF5D4]">
              <Clock className="h-4 w-4 text-[#EE6C4D]" />
              {clockStr}
            </div>
            <span className="hidden text-xs font-bold text-[#B8DABF] sm:inline">
              {staffName}
            </span>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FCE4E4] px-3 py-2 text-xs font-extrabold text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      {/* Main Ticket Grid */}
      <main className="mx-auto w-full max-w-[1680px] flex-1 p-4 sm:p-6">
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
                            onClick={() => setSelectedRecipeItem(item)}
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

      {/* Bottom Sticky Standard Recipe & Live Connection Bar */}
      <footer className="sticky bottom-0 z-20 border-t border-[#2F5740] bg-[#0E1E16]/95 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#5D9668] to-[#477A52] text-white shadow-xs">
              <BookOpen className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FEF5D4]">
                Standar Resep &amp; Takaran —{" "}
                <span className="text-white">
                  {selectedRecipeItem?.menu_name || "Ketuk item pada tiket"}
                </span>
              </p>
              {selectedRecipeItem ? (
                <p className="mt-0.5 text-xs leading-relaxed text-[#E5F3E7]">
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
                <p className="mt-0.5 text-xs text-[#B8DABF]">
                  Ketuk salah satu item menu pada kartu pesanan di atas untuk melihat panduan resep &amp; gramasi.
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs font-extrabold">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${
                wsConnected
                  ? "bg-[#E5F3E7] text-[#2F855A]"
                  : "bg-[#FEF5D4] text-[#92400E]"
              }`}
            >
              {wsConnected ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              POS Live: {wsConnected ? "Terhubung" : "Menyambung"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2F5740] bg-[#1B3527] px-3 py-1.5 text-[#E5F3E7]">
              <Printer className="h-3.5 w-3.5 text-[#FEF5D4]" />
              Printer: Siap
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
