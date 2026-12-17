"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  LayoutDashboard,
  LogOut,
  Printer,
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

  const activeOrders = useMemo(() => {
    return orders
      .filter((o) => o.status !== "cancelled" && o.status !== "served")
      .filter((o) => (statusFilter === "all" ? true : o.status === statusFilter))
      .filter((o) =>
        station === "all" ? true : o.items.some((i) => i.station === station)
      );
  }, [orders, station, statusFilter]);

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
      : "SEMUA STASIUN KDS";

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#1F3A2B] text-[#FDFCF6]">
      {/* Vibrant Matcha KDS Header */}
      <header className="border-b-2 border-[#477A52] bg-[#5D9668] px-3 py-3 text-white shadow-sm sm:px-5 sm:py-3.5">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#477A52]">
              <ChefHat className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-xl font-extrabold tracking-tight">
                  {stationTitle}
                </h1>
                <span className="rounded-full bg-[#FEF5D4] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1F3A2B]">
                  Pendopo Coffee Purwakarta
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-3 text-xs text-[#E5F3E7]">
                <span className="tabular-nums">
                  Antrean Aktif: <strong className="text-white">{activeOrders.length} Tiket</strong>
                </span>
                <span>•</span>
                <span>Rata-rata: <strong>07:40</strong></span>
              </div>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
            <div className="flex max-w-full overflow-x-auto rounded-xl bg-[#477A52] p-1 text-xs font-bold">
              {[
                { id: "all", label: "Semua" },
                { id: "bar", label: "Barista & Bar" },
                { id: "hot_kitchen", label: "Dapur Panas" },
                { id: "pastry", label: "Pastry" },
              ].map((st) => (
                <button
                  key={st.id}
                  onClick={() => setStation(st.id as "all" | KitchenStation)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 transition ${
                    station === st.id
                      ? "bg-[#EE6C4D] text-white"
                      : "text-[#E5F3E7] hover:text-white"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex max-w-full overflow-x-auto rounded-xl bg-[#477A52] p-1 text-xs font-bold">
              {[
                { id: "all", label: "Semua" },
                { id: "received", label: "Diterima" },
                { id: "preparing", label: "Dibuat" },
                { id: "ready", label: "Siap" },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setStatusFilter(s.id as "all" | OrderStatus)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 transition ${
                    statusFilter === s.id
                      ? "bg-[#FEF5D4] text-[#1F3A2B]"
                      : "text-[#E5F3E7] hover:text-white"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {canOpenDashboard && (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/20 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/30"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Dashboard
              </Link>
            )}
            <div className="tabular-nums flex items-center gap-1.5 rounded-xl bg-[#1F3A2B] px-3 py-1.5 text-sm font-extrabold text-[#FEF5D4]">
              <Clock className="h-4 w-4 text-[#EE6C4D]" />
              {clockStr}
            </div>
            <span className="hidden text-xs font-semibold text-[#E5F3E7] sm:inline">
              {staffName}
            </span>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FCE4E4] px-3 py-1.5 text-xs font-bold text-[#DC2626]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      {/* Main Ticket Grid */}
      <main className="mx-auto w-full max-w-[1680px] flex-1 p-5">
        {activeOrders.length === 0 ? (
          <div className="flex h-80 flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#477A52] bg-[#284A37]/60 text-center">
            <CheckCircle2 className="h-12 w-12 text-[#B8DABF]" />
            <h2 className="font-display mt-3 text-2xl font-extrabold text-white">
              Semua Antrean Selesai!
            </h2>
            <p className="mt-1 text-sm text-[#B8DABF]">
              Pesanan baru dari QR Meja atau POS muncul otomatis secara real-time.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {activeOrders.map((order) => {
              const elapsed = formatElapsed(order.created_at, nowMs);
              const isLate = elapsed.minutes >= 12;
              const isWarning = elapsed.minutes >= 7 && !isLate;

              const borderClass = isLate
                ? "border-[#EE6C4D] ring-2 ring-[#EE6C4D]/40"
                : isWarning
                ? "border-[#F5DF98]"
                : order.status === "ready"
                ? "border-[#B8DABF]"
                : "border-[#5D9668]";

              const actionBtn =
                order.status === "received"
                  ? { label: "MULAI PROSES", cls: "bg-[#EE6C4D] text-white hover:bg-[#DC5A3B]" }
                  : order.status === "preparing"
                  ? { label: "SIAP / SELESAI", cls: "bg-[#5D9668] text-white hover:bg-[#477A52]" }
                  : { label: "TANDAI DIANTAR", cls: "bg-[#E3F0FB] text-[#1E40AF] hover:brightness-95" };

              return (
                <article
                  key={order.id}
                  className={`flex flex-col rounded-2xl border-2 bg-[#284A37] shadow-lg transition ${borderClass}`}
                >
                  <div className="flex items-center justify-between border-b border-[#3D6B51] px-4 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-lg font-extrabold text-white">
                          {order.table_label || "Takeaway"}
                        </span>
                        <span className="rounded-full bg-[#FEF5D4] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1F3A2B]">
                          {order.order_number}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-[#B8DABF]">
                        {order.order_type === "takeaway" ? "Takeaway" : "Dine-In"} •{" "}
                        {order.status}
                      </p>
                    </div>

                    <div
                      className={`tabular-nums flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-sm font-extrabold ${
                        isLate
                          ? "bg-[#EE6C4D] text-white"
                          : isWarning
                          ? "bg-[#FEF5D4] text-[#92400E]"
                          : "bg-[#1F3A2B] text-[#B8DABF]"
                      }`}
                    >
                      {isLate && <Flame className="h-4 w-4" />}
                      {elapsed.label}
                    </div>
                  </div>

                  <div className="flex-1 space-y-2.5 p-4">
                    {order.items
                      .filter((it) => station === "all" || it.station === station)
                      .map((item) => {
                        const isSelected = selectedRecipeItem?.id === item.id;
                        return (
                          <div
                            key={item.id}
                            onClick={() => setSelectedRecipeItem(item)}
                            className={`cursor-pointer rounded-xl border p-2.5 transition ${
                              isSelected
                                ? "border-[#FEF5D4] bg-[#1F3A2B]"
                                : "border-[#3D6B51] bg-[#1F3A2B]/65 hover:border-[#B8DABF]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-extrabold text-white">
                                <span className="tabular-nums mr-1.5 text-[#FEF5D4]">
                                  {item.quantity}×
                                </span>
                                {item.menu_name}
                              </p>
                              <span className="shrink-0 rounded-full bg-[#3D6B51] px-2 py-0.5 text-[10px] font-bold uppercase text-[#E5F3E7]">
                                {item.station}
                              </span>
                            </div>

                            {item.selected_variants.length > 0 && (
                              <p className="mt-1 text-xs text-[#E5F3E7]">
                                {item.selected_variants.join(" • ")}
                              </p>
                            )}

                            {item.allergy_note && (
                              <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#FCE4E4] px-2.5 py-1.5 text-xs font-extrabold text-[#DC2626]">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>{item.allergy_note}</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>

                  <div className="border-t border-[#3D6B51] p-3">
                    <button
                      onClick={() => advanceOrderStatus(order)}
                      className={`w-full rounded-xl py-3 text-xs font-extrabold tracking-wider transition ${actionBtn.cls}`}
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

      {/* Footer Bar: Standard Recipe */}
      <footer className="border-t border-[#3D6B51] bg-[#172D21] px-5 py-3.5">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-4">
          <div className="flex flex-1 items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#5D9668] text-white">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FEF5D4]">
                Resep Cepat Standar —{" "}
                <span className="text-white">
                  {selectedRecipeItem?.menu_name || "Pilih Item"}
                </span>
              </p>
              {selectedRecipeItem ? (
                <p className="mt-1 text-xs text-[#E5F3E7]">
                  {selectedRecipeItem.recipe_specs.length > 0 && (
                    <strong className="mr-3 text-[#B8DABF]">
                      Takaran:{" "}
                      {selectedRecipeItem.recipe_specs
                        .map((r) => `${r.ingredient_name} ${r.quantity}${r.unit}`)
                        .join(" · ")}
                    </strong>
                  )}
                  Langkah: {selectedRecipeItem.recipe_steps.join(" → ")}
                </p>
              ) : (
                <p className="text-xs text-[#B8DABF]">
                  Ketuk salah satu item pada tiket untuk melihat standar resep.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs font-bold">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${
                wsConnected
                  ? "bg-[#E5F3E7] text-[#2F855A]"
                  : "bg-[#FEF5D4] text-[#92400E]"
              }`}
            >
              {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              POS Live: {wsConnected ? "Terhubung" : "Menyambung"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#284A37] px-3 py-1 text-[#E5F3E7]">
              <Printer className="h-3.5 w-3.5 text-[#FEF5D4]" />
              Printer: Siap
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
