"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  ChefHat,
  CreditCard,
  MapPin,
  Music,
  Package,
  Palette,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UtensilsCrossed,
} from "lucide-react";
import { authFetch, formatRp, formatTimeWib } from "@/lib/api";
import type { DashboardSummary } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

export default function OwnerDashboardPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Dashboard Multi-Cabang Owner"
    >
      {(session, logout) => (
        <OwnerDashboardContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function OwnerDashboardContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");

  const loadDashboard = useCallback(async () => {
    const query = selectedBranchId === "all" ? "" : `?branch_id=${selectedBranchId}`;
    try {
      const sumRes = await authFetch<DashboardSummary>(`/dashboard/summary${query}`);
      setSummary(sumRes);
    } catch {
      // ignore
    }
  }, [selectedBranchId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const maxBranchRevenue = Math.max(
    1,
    ...(summary?.branch_performances.map((b) => b.revenue_today) || [1])
  );
  const maxPeakOrders = Math.max(
    1,
    ...(summary?.peak_hours.map((p) => p.orders) || [1])
  );

  const todayDateStr = new Date().toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Ringkasan Operasional & Performa"
      subtitle="Pantau omzet real-time, keterisian meja, stok bahan, dan kontrol penuh seluruh sistem kafe."
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2 text-xs font-extrabold text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
          >
            <option value="all">Semua Cabang ({summary?.branch_performances.length || 3})</option>
            <option value="11111111-0001-0001-0001-111111111111">
              Pendopo Purwakarta (Sadang)
            </option>
            <option value="11111111-0002-0002-0002-111111111111">
              Pendopo Situ Buleud
            </option>
            <option value="11111111-0003-0003-0003-111111111111">
              Pendopo Karawang
            </option>
          </select>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5DF98] bg-[#FEF5D4] px-3.5 py-1.5 text-xs font-extrabold text-[#92400E]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Paket {summary?.plan_code || "Bisnis"}
          </span>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Executive Welcome Hero Banner */}
        <section className="relative overflow-hidden rounded-3xl border-2 border-[#B8DABF] bg-gradient-to-r from-[#1F3A2B] via-[#2C523D] to-[#477A52] p-5 text-white shadow-md sm:p-7">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#FEF5D4]/15 blur-3xl" />
          <div className="pointer-events-none absolute bottom-0 left-1/3 h-32 w-64 rounded-full bg-[#EE6C4D]/15 blur-2xl" />

          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-[#FEF5D4] backdrop-blur-xs">
                <Sparkles className="h-3.5 w-3.5" />
                {todayDateStr}
              </span>
              <h2 className="font-display mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Selamat Datang, {session.user.full_name}
              </h2>
              <p className="mt-1 max-w-xl text-xs text-[#E5F3E7]/90 sm:text-sm">
                Semua transaksi POS, antrean Dapur (KDS), reservasi web, dan stok resep bahan terpantau langsung di satu layar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/pos"
                className="inline-flex items-center gap-2 rounded-2xl bg-[#EE6C4D] px-5 py-3 text-xs font-extrabold text-white shadow-lg shadow-black/20 transition hover:-translate-y-0.5 hover:bg-[#DC5A3B]"
              >
                <CreditCard className="h-4 w-4" />
                Buka Layar Kasir (POS)
              </Link>
              <Link
                href="/kds"
                className="inline-flex items-center gap-2 rounded-2xl border border-white/25 bg-white/15 px-5 py-3 text-xs font-extrabold text-white backdrop-blur-xs transition hover:bg-white/25"
              >
                <ChefHat className="h-4 w-4 text-[#FEF5D4]" />
                Layar Dapur (KDS)
              </Link>
            </div>
          </div>
        </section>

        {/* 4 Elevated Pastel Pop KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="group rounded-3xl border-2 border-[#B8DABF] bg-white p-5 shadow-2xs transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#477A52]">
                Total Omzet Hari Ini
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E5F3E7] text-[#477A52]">
                <TrendingUp className="h-4 w-4" />
              </div>
            </div>
            <p className="tabular-nums font-display mt-3 text-3xl font-extrabold text-[#1F3A2B]">
              {formatRp(summary?.total_revenue_today || 0)}
            </p>
            <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#E5F3E7] px-2.5 py-0.5 text-[11px] font-extrabold text-[#2F855A]">
              +14,2% vs rata-rata pekan lalu
            </div>
          </div>

          <div className="group rounded-3xl border-2 border-[#F5DF98] bg-white p-5 shadow-2xs transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#B45309]">
                Total Transaksi
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FEF5D4] text-[#B45309]">
                <BarChart3 className="h-4 w-4" />
              </div>
            </div>
            <p className="tabular-nums font-display mt-3 text-3xl font-extrabold text-[#1F3A2B]">
              {summary?.total_transactions_today || 0}
            </p>
            <p className="mt-2 text-xs font-semibold text-[#5C7265]">
              68% QRIS Dinamis • 32% Tunai
            </p>
          </div>

          <div className="group rounded-3xl border-2 border-[#B7D5F0] bg-white p-5 shadow-2xs transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#1D4ED8]">
                Booking &amp; Reservasi
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E3F0FB] text-[#1D4ED8]">
                <Calendar className="h-4 w-4" />
              </div>
            </div>
            <p className="tabular-nums font-display mt-3 text-3xl font-extrabold text-[#1F3A2B]">
              {summary?.active_bookings_today || 0}
            </p>
            <Link
              href="/dashboard/tables"
              className="mt-2 inline-flex items-center gap-1 text-xs font-extrabold text-[#2563EB] hover:underline"
            >
              Kelola denah &amp; check-in <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="group rounded-3xl border-2 border-[#F3BFC2] bg-white p-5 shadow-2xs transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#DC2626]">
                Peringatan Stok Kritis
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FCE4E4] text-[#DC2626]">
                <AlertTriangle className="h-4 w-4" />
              </div>
            </div>
            <p className="tabular-nums font-display mt-3 text-3xl font-extrabold text-[#DC2626]">
              {summary?.critical_stock_alerts || 0} Bahan
            </p>
            <Link
              href="/dashboard/inventory"
              className="mt-2 inline-flex items-center gap-1 text-xs font-extrabold text-[#EE6C4D] hover:underline"
            >
              Kelola &amp; restock sekarang <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </section>

        {/* Quick Admin Control Center Shortcuts */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-base font-extrabold text-[#1F3A2B]">
              Akses Cepat Pengaturan Admin
            </h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {[
              {
                href: "/dashboard/landing",
                title: "Landing Page",
                sub: "Promo, hero & galeri",
                icon: Palette,
                bg: "bg-[#E3F0FB] border-[#B7D5F0]",
                iconBg: "bg-[#2563EB]",
              },
              {
                href: "/dashboard/events",
                title: "Event & Nobar",
                sub: "Live music & acara",
                icon: Music,
                bg: "bg-[#FEF5D4] border-[#F5DF98]",
                iconBg: "bg-[#EE6C4D]",
              },
              {
                href: "/dashboard/menus",
                title: "Menu & Harga",
                sub: "109 menu & stok",
                icon: UtensilsCrossed,
                bg: "bg-[#E5F3E7] border-[#B8DABF]",
                iconBg: "bg-[#5D9668]",
              },
              {
                href: "/dashboard/tables?mode=designer",
                title: "Layout Meja",
                sub: "Peta drag-and-drop",
                icon: MapPin,
                bg: "bg-[#FCE4E4] border-[#F3BFC2]",
                iconBg: "bg-[#D97706]",
              },
              {
                href: "/dashboard/inventory",
                title: "Stok & Opname",
                sub: "Bahan & waste log",
                icon: Package,
                bg: "bg-[#E5F3E7] border-[#B8DABF]",
                iconBg: "bg-[#0D9488]",
              },
              {
                href: "/dashboard/settings",
                title: "Cabang & QRIS",
                sub: "1/Multi cabang, PBJT",
                icon: Settings,
                bg: "bg-[#F1F5F9] border-[#CBD5E1]",
                iconBg: "bg-[#1F3A2B]",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group flex flex-col justify-between rounded-2xl border-2 p-3.5 transition hover:-translate-y-0.5 hover:shadow-md ${item.bg}`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-xs ${item.iconBg}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-[#5C7265] transition group-hover:translate-x-0.5 group-hover:text-[#1F3A2B]" />
                  </div>
                  <div className="mt-3">
                    <p className="font-display text-sm font-extrabold text-[#1F3A2B]">
                      {item.title}
                    </p>
                    <p className="text-[11px] font-medium text-[#5C7265]">{item.sub}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Charts Row */}
        <section className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-3xl border border-[#DCE7DD] bg-white p-5 shadow-2xs lg:col-span-7">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-extrabold">
                  Perbandingan Omzet per Cabang
                </h2>
                <p className="text-xs text-[#5C7265]">
                  Akumulasi penjualan bersih hari ini secara real-time
                </p>
              </div>
              <span className="rounded-full bg-[#E5F3E7] px-3 py-1 text-[11px] font-extrabold text-[#477A52]">
                Live Sync
              </span>
            </div>
            <div className="mt-5 space-y-4">
              {summary?.branch_performances.map((b) => {
                const pct = Math.max(
                  10,
                  Math.round((b.revenue_today / maxBranchRevenue) * 100)
                );
                return (
                  <div
                    key={b.branch_id}
                    className="rounded-2xl border border-[#DCE7DD]/80 bg-[#FDFCF6] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <div className="min-w-0">
                        <span className="font-extrabold text-[#1F3A2B]">
                          {b.branch_name}
                        </span>
                        <span className="ml-1.5 text-[11px] font-medium text-[#5C7265]">
                          ({b.city})
                        </span>
                      </div>
                      <span className="tabular-nums shrink-0 text-sm font-extrabold text-[#EE6C4D]">
                        {formatRp(b.revenue_today)}
                      </span>
                    </div>
                    <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-[#E5F3E7]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#5D9668] via-[#7AB383] to-[#EE6C4D] transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl border border-[#DCE7DD] bg-white p-5 shadow-2xs lg:col-span-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-extrabold">Tren Jam Ramai</h2>
                <p className="text-xs text-[#5C7265]">
                  Distribusi jumlah order masuk per jam
                </p>
              </div>
              <span className="rounded-full bg-[#FEF5D4] px-2.5 py-1 text-[10px] font-extrabold text-[#92400E]">
                Puncak: {maxPeakOrders} order
              </span>
            </div>
            <div className="mt-6 flex h-48 items-end justify-between gap-2.5 px-1">
              {summary?.peak_hours.map((pt) => {
                const hPct = Math.max(
                  15,
                  Math.round((pt.orders / maxPeakOrders) * 100)
                );
                const isPeak = pt.orders === maxPeakOrders;
                return (
                  <div
                    key={pt.hour}
                    className="flex flex-1 flex-col items-center gap-1.5"
                  >
                    <span
                      className={`tabular-nums rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                        isPeak
                          ? "bg-[#FCE4E4] text-[#DC2626]"
                          : "text-[#5C7265]"
                      }`}
                    >
                      {pt.orders}
                    </span>
                    <div className="flex h-32 w-full items-end rounded-t-xl bg-[#F3F8F4] p-0.5">
                      <div
                        className={`w-full rounded-t-xl transition-all duration-500 ${
                          isPeak
                            ? "bg-gradient-to-t from-[#EE6C4D] to-[#F59E0B]"
                            : "bg-gradient-to-t from-[#477A52] to-[#7AB383]"
                        }`}
                        style={{ height: `${hPct}%` }}
                      />
                    </div>
                    <span className="tabular-nums text-[10px] font-bold text-[#5C7265]">
                      {pt.hour}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom Tables: Branch Status + Security Audit Log */}
        <section className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-3xl border border-[#DCE7DD] bg-white p-5 shadow-2xs lg:col-span-7">
            <h2 className="font-display text-lg font-extrabold">
              Status Operasional Cabang Hari Ini
            </h2>

            {/* Mobile Cards */}
            <div className="mt-4 space-y-2.5 sm:hidden">
              {summary?.branch_performances.map((b) => (
                <div
                  key={b.branch_id}
                  className="rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-extrabold">{b.branch_name}</p>
                    <span className="rounded-full bg-[#E5F3E7] px-2.5 py-0.5 text-[10px] font-extrabold text-[#2F855A]">
                      {b.is_open ? "BUKA" : "TUTUP"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#5C7265]">
                    {b.city} • Kasir: {b.active_cashier}
                  </p>
                  <div className="mt-2 flex items-center justify-between border-t border-[#DCE7DD] pt-2">
                    <span className="tabular-nums font-extrabold text-[#EE6C4D]">
                      {formatRp(b.revenue_today)}
                    </span>
                    <span className="tabular-nums font-bold text-[#5C7265]">
                      Meja: {b.occupied_tables}/{b.total_tables}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE7DD] text-[10px] font-extrabold uppercase tracking-wider text-[#5C7265]">
                    <th className="pb-2.5">Cabang</th>
                    <th className="pb-2.5">Status</th>
                    <th className="pb-2.5">Kasir Shift</th>
                    <th className="pb-2.5 text-right">Penjualan</th>
                    <th className="pb-2.5 text-center">Meja Terisi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE7DD]/70">
                  {summary?.branch_performances.map((b) => (
                    <tr key={b.branch_id} className="transition hover:bg-[#FDFCF6]">
                      <td className="py-3 font-extrabold text-[#1F3A2B]">
                        {b.branch_name}
                        <span className="block text-[11px] font-medium text-[#5C7265]">
                          {b.city}
                        </span>
                      </td>
                      <td className="py-3">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#E5F3E7] px-2.5 py-0.5 text-[10px] font-extrabold text-[#2F855A]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#2F855A]" />
                          {b.is_open ? "BUKA" : "TUTUP"}
                        </span>
                      </td>
                      <td className="py-3 font-semibold text-[#5C7265]">
                        {b.active_cashier}
                      </td>
                      <td className="tabular-nums py-3 text-right font-extrabold text-[#1F3A2B]">
                        {formatRp(b.revenue_today)}
                      </td>
                      <td className="tabular-nums py-3 text-center">
                        <span className="rounded-lg bg-[#FEF5D4] px-2 py-1 font-extrabold text-[#92400E]">
                          {b.occupied_tables}/{b.total_tables}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-3xl border border-[#DCE7DD] bg-white p-5 shadow-2xs lg:col-span-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-extrabold">
                  Audit Log Keamanan
                </h2>
                <p className="text-xs text-[#5C7265]">
                  Catatan otorisasi PIN, void &amp; perubahan sistem
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E5F3E7] text-[#477A52]">
                <ShieldCheck className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-4 max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
              {summary?.recent_audit_logs.slice(0, 8).map((log) => {
                const isDanger = log.action.includes("FORCE") || log.action.includes("VOID");
                return (
                  <div
                    key={log.id}
                    className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
                      isDanger
                        ? "border-[#F3BFC2] bg-[#FCE4E4]/50"
                        : "border-[#DCE7DD] bg-[#FDFCF6]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-[#1F3A2B]">
                        {log.actor_name}
                      </span>
                      <span className="tabular-nums text-[10px] font-semibold text-[#5C7265]">
                        {formatTimeWib(log.created_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#5C7265]">
                      {log.details}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
