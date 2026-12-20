"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarClock,
  ChefHat,
  CreditCard,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { authFetch, formatRp, formatTimeWib } from "@/lib/api";
import type { BranchPerformance, DashboardSummary } from "@/lib/types";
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
  const [branchOptions, setBranchOptions] = useState<BranchPerformance[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  const loadDashboard = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      const query =
        selectedBranchId === "all" ? "" : `?branch_id=${selectedBranchId}`;
      try {
        const sumRes = await authFetch<DashboardSummary>(
          `/dashboard/summary${query}`
        );
        setSummary(sumRes);
        if (selectedBranchId === "all" && sumRes.branch_performances.length > 0) {
          setBranchOptions(sumRes.branch_performances);
        }
        setLastUpdated(
          new Date().toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
          })
        );
      } catch {
        // ignore network hiccup
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedBranchId]
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const branches = summary?.branch_performances || [];
  const totalRevenueToday = summary?.total_revenue_today || 0;
  const totalTxToday = summary?.total_transactions_today || 0;
  const avgOrderValue =
    totalTxToday > 0 ? Math.round(totalRevenueToday / totalTxToday) : 0;

  const openBranchesCount = branches.filter((b) => b.is_open).length;
  const totalOccupiedTables = branches.reduce(
    (acc, b) => acc + (b.occupied_tables || 0),
    0
  );
  const totalTables = branches.reduce((acc, b) => acc + (b.total_tables || 0), 0);
  const occupancyPct =
    totalTables > 0 ? Math.round((totalOccupiedTables / totalTables) * 100) : 0;

  const criticalStock = summary?.critical_stock_alerts || 0;

  const maxBranchRevenue = Math.max(
    1,
    ...branches.map((b) => b.revenue_today)
  );
  const peakHours = summary?.peak_hours || [];
  const maxPeakOrders = Math.max(1, ...peakHours.map((p) => p.orders));
  const peakSlot = peakHours.find(
    (p) => p.orders === maxPeakOrders && p.orders > 0
  );

  const todayDateStr = new Date().toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const dropdownBranches =
    branchOptions.length > 0 ? branchOptions : branches;

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Ringkasan Operasional"
      subtitle="Pantau performa penjualan, keterisian meja, menu terlaris, dan aktivitas keamanan cabang."
      headerRight={
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <select
              aria-label="Pilih Cabang"
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="w-full max-w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors focus:border-[#5D9668] focus:outline-none sm:w-auto sm:min-w-[200px]"
            >
              <option value="all">
                Semua Cabang ({dropdownBranches.length || 1})
              </option>
              {dropdownBranches.map((b) => (
                <option key={b.branch_id} value={b.branch_id}>
                  {b.branch_name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => loadDashboard(true)}
            disabled={refreshing}
            title="Segarkan Data"
            aria-label="Segarkan Data"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DCE7DD] bg-white text-[#5C7265] transition-colors hover:bg-[#FDFCF6] hover:text-[#1F3A2B] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Quiet Executive Action Strip (No decorative gradient banner or filler) */}
        <section className="flex flex-col gap-3 rounded-2xl border border-[#DCE7DD] bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5C7265]">
              <span className="font-medium text-[#1F3A2B]">{todayDateStr}</span>
              <span aria-hidden="true">•</span>
              <span>Halo, {session.user.full_name}</span>
              {summary?.plan_code && (
                <>
                  <span aria-hidden="true">•</span>
                  <span className="font-medium text-[#477A52]">
                    Paket {summary.plan_code}
                  </span>
                </>
              )}
              {lastUpdated && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">
                    •
                  </span>
                  <span className="tabular-nums hidden sm:inline">
                    Diperbarui {lastUpdated}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/reports"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]"
            >
              <BarChart3 className="h-3.5 w-3.5 text-[#477A52]" />
              Laporan P&amp;L
            </Link>
            <Link
              href="/kds"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]"
            >
              <ChefHat className="h-3.5 w-3.5 text-[#477A52]" />
              Layar Dapur
            </Link>
            <Link
              href="/pos"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5D9668] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#477A52]"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Buka Kasir
            </Link>
          </div>
        </section>

        {/* 4 Precision KPI Cards — Unified Hairline Surface, 100% Real Data */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* KPI 1: Revenue */}
          <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5 transition-colors hover:border-[#B8DABF]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#5C7265]">
                Omzet Hari Ini
              </span>
              <TrendingUp className="h-4 w-4 text-[#477A52]" strokeWidth={1.75} />
            </div>
            {loading ? (
              <div className="mt-3 h-8 w-36 animate-pulse rounded-md bg-[#F3F8F4]" />
            ) : (
              <p className="tabular-nums font-display mt-2.5 text-2xl font-bold tracking-tight text-[#1F3A2B] sm:text-[26px]">
                {formatRp(totalRevenueToday)}
              </p>
            )}
            <p className="tabular-nums mt-2 text-xs text-[#5C7265]">
              {totalTxToday > 0
                ? `Rata-rata ${formatRp(avgOrderValue)} per transaksi`
                : "Belum ada transaksi selesai hari ini"}
            </p>
          </div>

          {/* KPI 2: Transactions */}
          <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5 transition-colors hover:border-[#B8DABF]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#5C7265]">
                Transaksi Tercatat
              </span>
              <ReceiptText className="h-4 w-4 text-[#5C7265]" strokeWidth={1.75} />
            </div>
            {loading ? (
              <div className="mt-3 h-8 w-20 animate-pulse rounded-md bg-[#F3F8F4]" />
            ) : (
              <p className="tabular-nums font-display mt-2.5 text-2xl font-bold tracking-tight text-[#1F3A2B] sm:text-[26px]">
                {totalTxToday}
              </p>
            )}
            <p className="tabular-nums mt-2 text-xs text-[#5C7265]">
              {branches.length > 0
                ? `${openBranchesCount} dari ${branches.length} cabang sedang beroperasi`
                : "Memuat status operasional cabang"}
            </p>
          </div>

          {/* KPI 3: Bookings & Table Occupancy */}
          <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5 transition-colors hover:border-[#B8DABF]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#5C7265]">
                Reservasi &amp; Okupansi
              </span>
              <CalendarClock className="h-4 w-4 text-[#5C7265]" strokeWidth={1.75} />
            </div>
            {loading ? (
              <div className="mt-3 h-8 w-28 animate-pulse rounded-md bg-[#F3F8F4]" />
            ) : (
              <div className="mt-2.5 flex items-baseline gap-2">
                <p className="tabular-nums font-display text-2xl font-bold tracking-tight text-[#1F3A2B] sm:text-[26px]">
                  {summary?.active_bookings_today || 0}
                </p>
                <span className="text-xs font-medium text-[#5C7265]">
                  booking aktif
                </span>
              </div>
            )}
            <div className="mt-2 flex items-center justify-between gap-2 text-xs">
              <span className="tabular-nums text-[#5C7265]">
                Meja terisi {totalOccupiedTables}/{totalTables} ({occupancyPct}%)
              </span>
              <Link
                href="/dashboard/tables"
                className="inline-flex items-center gap-0.5 font-semibold text-[#477A52] hover:underline"
              >
                Denah
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* KPI 4: Critical Stock Alerts */}
          <div
            className={`rounded-2xl border bg-white p-5 transition-colors ${
              criticalStock > 0
                ? "border-[#F3BFC2] hover:border-[#DC2626]"
                : "border-[#DCE7DD] hover:border-[#B8DABF]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#5C7265]">
                Peringatan Stok Bahan
              </span>
              <AlertTriangle
                className={`h-4 w-4 ${
                  criticalStock > 0 ? "text-[#DC2626]" : "text-[#5C7265]"
                }`}
                strokeWidth={1.75}
              />
            </div>
            {loading ? (
              <div className="mt-3 h-8 w-24 animate-pulse rounded-md bg-[#F3F8F4]" />
            ) : (
              <div className="mt-2.5 flex items-baseline gap-2">
                <p
                  className={`tabular-nums font-display text-2xl font-bold tracking-tight sm:text-[26px] ${
                    criticalStock > 0 ? "text-[#DC2626]" : "text-[#1F3A2B]"
                  }`}
                >
                  {criticalStock}
                </p>
                <span className="text-xs font-medium text-[#5C7265]">
                  bahan di bawah batas
                </span>
              </div>
            )}
            <div className="mt-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-[#5C7265]">
                {criticalStock > 0
                  ? "Perlu restock segera"
                  : "Semua stok aman"}
              </span>
              <Link
                href="/dashboard/inventory"
                className={`inline-flex items-center gap-0.5 font-semibold hover:underline ${
                  criticalStock > 0 ? "text-[#DC2626]" : "text-[#477A52]"
                }`}
              >
                Inventori
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* Analytical Charts Row */}
        <section className="grid gap-5 lg:grid-cols-12">
          {/* Revenue Comparison by Branch */}
          <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5 lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#DCE7DD]/60 pb-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                  Perbandingan Omzet Cabang
                </h2>
                <p className="mt-0.5 text-xs text-[#5C7265]">
                  Kontribusi penjualan bersih hari ini per outlet
                </p>
              </div>
              <span className="tabular-nums text-xs font-semibold text-[#5C7265]">
                Total {formatRp(totalRevenueToday)}
              </span>
            </div>

            <div className="mt-4 space-y-4">
              {branches.length === 0 && !loading ? (
                <p className="py-8 text-center text-xs text-[#5C7265]">
                  Belum ada data cabang untuk ditampilkan.
                </p>
              ) : (
                branches.map((b) => {
                  const pct =
                    b.revenue_today > 0
                      ? Math.max(
                          4,
                          Math.round((b.revenue_today / maxBranchRevenue) * 100)
                        )
                      : 0;
                  const sharePct =
                    totalRevenueToday > 0
                      ? Math.round((b.revenue_today / totalRevenueToday) * 100)
                      : 0;
                  return (
                    <div key={b.branch_id} className="space-y-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-[#5C7265]" />
                          <span className="truncate text-sm font-semibold text-[#1F3A2B]">
                            {b.branch_name}
                          </span>
                          <span className="hidden text-xs text-[#5C7265] sm:inline">
                            {b.city}
                          </span>
                        </div>
                        <div className="tabular-nums flex items-baseline gap-2.5 text-xs">
                          <span className="text-[#5C7265]">
                            {b.transactions_today} trx ({sharePct}%)
                          </span>
                          <span className="font-semibold text-[#1F3A2B]">
                            {formatRp(b.revenue_today)}
                          </span>
                        </div>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#F3F8F4]">
                        <div
                          className="h-full rounded-full bg-[#5D9668] transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Peak Hours Distribution */}
          <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5 lg:col-span-5">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#DCE7DD]/60 pb-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                  Distribusi Jam Ramai
                </h2>
                <p className="mt-0.5 text-xs text-[#5C7265]">
                  Volume order masuk berdasarkan jam operasional
                </p>
              </div>
              {peakSlot && (
                <span className="tabular-nums rounded-md bg-[#E5F3E7] px-2 py-0.5 text-[11px] font-semibold text-[#1F3A2B]">
                  Puncak {peakSlot.hour} ({peakSlot.orders})
                </span>
              )}
            </div>

            <div className="mt-5 overflow-x-auto pb-1">
              <div className="flex h-44 min-w-[280px] items-end justify-between gap-2 border-b border-[#DCE7DD] px-1 pb-2">
                {peakHours.map((pt) => {
                  const hPct =
                    pt.orders > 0
                      ? Math.max(12, Math.round((pt.orders / maxPeakOrders) * 100))
                      : 4;
                  const isPeak = pt.orders === maxPeakOrders && pt.orders > 0;
                  return (
                    <div
                      key={pt.hour}
                      className="flex flex-1 flex-col items-center gap-1.5"
                    >
                      <span
                        className={`tabular-nums text-[11px] ${
                          isPeak
                            ? "font-bold text-[#EE6C4D]"
                            : "font-medium text-[#5C7265]"
                        }`}
                      >
                        {pt.orders}
                      </span>
                      <div className="flex h-32 w-full max-w-[34px] items-end rounded-t-md bg-[#F3F8F4]/70">
                        <div
                          className={`w-full rounded-t-md transition-all duration-500 ${
                            isPeak ? "bg-[#EE6C4D]" : "bg-[#5D9668]"
                          }`}
                          style={{ height: `${hPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex min-w-[280px] justify-between gap-2 px-1">
                {peakHours.map((pt) => (
                  <span
                    key={pt.hour}
                    className="tabular-nums flex-1 text-center text-[10px] font-medium text-[#5C7265]"
                  >
                    {pt.hour}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Operations, Top Menus & Security Audit */}
        <section className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            {/* Branch Operational Status */}
            <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5">
              <div className="flex items-center justify-between gap-2 border-b border-[#DCE7DD]/60 pb-3.5">
                <div>
                  <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                    Status Operasional Cabang
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5C7265]">
                    Shift kasir aktif, keterisian meja, dan status buka outlet
                  </p>
                </div>
                <Link
                  href="/dashboard/settings"
                  className="text-xs font-semibold text-[#477A52] hover:underline"
                >
                  Atur cabang
                </Link>
              </div>

              {/* Mobile Cards (< sm) */}
              <div className="mt-3 divide-y divide-[#DCE7DD]/70 sm:hidden">
                {branches.map((b) => (
                  <div key={b.branch_id} className="py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[#1F3A2B]">
                        {b.branch_name}
                      </p>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1F3A2B]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            b.is_open ? "bg-emerald-500" : "bg-rose-500"
                          }`}
                        />
                        {b.is_open ? "Buka" : "Tutup"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#5C7265]">
                      {b.city} • Kasir: {b.active_cashier}
                    </p>
                    <div className="tabular-nums mt-2 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1F3A2B]">
                        {formatRp(b.revenue_today)}
                      </span>
                      <span className="text-[#5C7265]">
                        Meja {b.occupied_tables}/{b.total_tables} •{" "}
                        {b.transactions_today} trx
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table (sm+) */}
              <div className="mt-3 hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE7DD] text-[11px] font-semibold text-[#5C7265]">
                      <th className="pb-2.5 pr-3 font-semibold">Cabang</th>
                      <th className="pb-2.5 pr-3 font-semibold">Status</th>
                      <th className="pb-2.5 pr-3 font-semibold">Kasir Shift</th>
                      <th className="pb-2.5 pr-3 text-center font-semibold">
                        Meja
                      </th>
                      <th className="pb-2.5 text-right font-semibold">
                        Penjualan
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE7DD]/70">
                    {branches.map((b) => (
                      <tr
                        key={b.branch_id}
                        className="transition-colors hover:bg-[#FDFCF6]"
                      >
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-[#1F3A2B]">
                            {b.branch_name}
                          </p>
                          <p className="text-[11px] text-[#5C7265]">{b.city}</p>
                        </td>
                        <td className="py-3 pr-3">
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#1F3A2B]">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                b.is_open ? "bg-emerald-500" : "bg-rose-500"
                              }`}
                            />
                            {b.is_open ? "Buka" : "Tutup"}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-[#5C7265]">
                          {b.active_cashier}
                        </td>
                        <td className="tabular-nums py-3 pr-3 text-center font-medium text-[#1F3A2B]">
                          {b.occupied_tables}/{b.total_tables}
                        </td>
                        <td className="tabular-nums py-3 text-right font-semibold text-[#1F3A2B]">
                          {formatRp(b.revenue_today)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Top Performing Menus (Real Backend Data) */}
            {(summary?.top_menus?.length || 0) > 0 && (
              <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5">
                <div className="flex items-center justify-between gap-2 border-b border-[#DCE7DD]/60 pb-3.5">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                      Menu Terlaris &amp; Margin
                    </h2>
                    <p className="mt-0.5 text-xs text-[#5C7265]">
                      Performa penjualan 30 hari terakhir beserta margin kotor
                    </p>
                  </div>
                  <Link
                    href="/dashboard/menus"
                    className="text-xs font-semibold text-[#477A52] hover:underline"
                  >
                    Kelola menu
                  </Link>
                </div>

                <div className="mt-2 divide-y divide-[#DCE7DD]/70">
                  {summary?.top_menus.slice(0, 5).map((item, idx) => (
                    <div
                      key={item.menu_id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="tabular-nums w-5 shrink-0 text-xs font-semibold text-[#5C7265]">
                          {idx + 1}.
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#1F3A2B]">
                            {item.name}
                          </p>
                          <p className="truncate text-[11px] text-[#5C7265]">
                            {item.category} • Margin{" "}
                            <span className="tabular-nums font-medium text-[#477A52]">
                              {Math.round(item.gross_margin_pct)}%
                            </span>
                          </p>
                        </div>
                      </div>
                      <div className="tabular-nums shrink-0 text-right">
                        <p className="text-xs font-semibold text-[#1F3A2B]">
                          {formatRp(item.revenue_estimate)}
                        </p>
                        <p className="text-[11px] text-[#5C7265]">
                          {item.sold_30d} terjual
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Security & System Audit Timeline */}
          <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-[#DCE7DD]/60 pb-3.5">
              <div>
                <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                  Log Aktivitas &amp; Keamanan
                </h2>
                <p className="mt-0.5 text-xs text-[#5C7265]">
                  Catatan otorisasi PIN, void, dan perubahan konfigurasi
                </p>
              </div>
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-[#477A52]"
                strokeWidth={1.75}
              />
            </div>

            <div className="mt-2 max-h-[460px] divide-y divide-[#DCE7DD]/70 overflow-y-auto pr-1">
              {(summary?.recent_audit_logs?.length || 0) === 0 ? (
                <p className="py-10 text-center text-xs text-[#5C7265]">
                  Belum ada catatan aktivitas terbaru.
                </p>
              ) : (
                summary?.recent_audit_logs.slice(0, 10).map((log) => {
                  const isCritical =
                    log.action.includes("FORCE") ||
                    log.action.includes("VOID") ||
                    log.action.includes("DELETE") ||
                    log.action.includes("REVOKE");
                  return (
                    <div key={log.id} className="flex items-start gap-3 py-3">
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          isCritical ? "bg-rose-500" : "bg-[#5D9668]"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-[#1F3A2B]">
                            {log.actor_name}
                          </span>
                          <span className="tabular-nums shrink-0 text-[11px] text-[#5C7265]">
                            {formatTimeWib(log.created_at)}
                          </span>
                        </div>
                        <p
                          className={`mt-0.5 text-xs leading-relaxed ${
                            isCritical ? "text-[#DC2626]" : "text-[#5C7265]"
                          }`}
                        >
                          {log.details}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
