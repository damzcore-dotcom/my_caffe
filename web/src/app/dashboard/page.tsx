"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CreditCard,
  Package,
  Palette,
  Settings,
  ShieldCheck,
  TrendingUp,
  UtensilsCrossed,
} from "lucide-react";
import { apiFetch, formatRp, formatTimeWib } from "@/lib/api";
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
      const sumRes = await apiFetch<DashboardSummary>(`/dashboard/summary${query}`);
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

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Ringkasan Operasional & Performa Cabang"
      subtitle="Pantau omzet real-time seluruh cabang, stok bahan, dan akses cepat ke pengaturan sistem."
      headerRight={
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2 text-xs font-bold text-[#1F3A2B]"
          >
            <option value="all">Semua Cabang (3)</option>
            <option value="11111111-0001-0001-0001-111111111111">Pendopo Purwakarta (Sadang)</option>
            <option value="11111111-0002-0002-0002-111111111111">Pendopo Situ Buleud</option>
            <option value="11111111-0003-0003-0003-111111111111">Pendopo Karawang</option>
          </select>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF5D4] px-3.5 py-1.5 text-xs font-extrabold text-[#92400E] border border-[#F5DF98]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Paket {summary?.plan_code || "Bisnis"}
          </span>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Quick Admin Settings Shortcuts */}
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href="/dashboard/landing"
            className="flex items-center gap-3.5 rounded-2xl border-2 border-[#B7D5F0] bg-[#E3F0FB] p-4 transition hover:-translate-y-0.5 hover:shadow-sm"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#2563EB] text-white">
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-sm font-extrabold">Tampilan Landing Page</p>
              <p className="text-xs text-[#5C7265]">Banner promo, hero, galeri foto &amp; cerita</p>
            </div>
          </Link>

          <Link
            href="/dashboard/menus"
            className="flex items-center gap-3.5 rounded-2xl border-2 border-[#B8DABF] bg-[#E5F3E7] p-4 transition hover:-translate-y-0.5 hover:shadow-sm"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#5D9668] text-white">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-sm font-extrabold">Atur Menu &amp; Harga</p>
              <p className="text-xs text-[#5C7265]">Tambah menu, harga cabang &amp; status habis</p>
            </div>
          </Link>

          <Link
            href="/dashboard/inventory"
            className="flex items-center gap-3.5 rounded-2xl border-2 border-[#F5DF98] bg-[#FEF5D4] p-4 transition hover:-translate-y-0.5 hover:shadow-sm"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EE6C4D] text-white">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-sm font-extrabold">Atur Stok &amp; Opname</p>
              <p className="text-xs text-[#5C7265]">Bahan baku, pembelian, waste &amp; opname</p>
            </div>
          </Link>

          <Link
            href="/dashboard/settings"
            className="flex items-center gap-3.5 rounded-2xl border-2 border-[#F3BFC2] bg-[#FCE4E4] p-4 transition hover:-translate-y-0.5 hover:shadow-sm"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1F3A2B] text-white">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-sm font-extrabold">Payment Gateway &amp; Promo</p>
              <p className="text-xs text-[#5C7265]">Midtrans/Xendit QRIS, PBJT &amp; voucher</p>
            </div>
          </Link>
        </section>

        {/* 4 Pastel Pop KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border-2 border-[#B8DABF] bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-bold text-[#477A52]">
              <span>Total Omzet Hari Ini</span>
              <TrendingUp className="h-4 w-4" />
            </div>
            <p className="tabular-nums font-display mt-2 text-3xl font-extrabold">
              {formatRp(summary?.total_revenue_today || 0)}
            </p>
            <p className="mt-1 text-xs font-bold text-[#2F855A]">+14,2% dari rata-rata pekan lalu</p>
          </div>

          <div className="rounded-2xl border-2 border-[#F5DF98] bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-bold text-[#B45309]">
              <span>Total Transaksi</span>
              <BarChart3 className="h-4 w-4" />
            </div>
            <p className="tabular-nums font-display mt-2 text-3xl font-extrabold">
              {summary?.total_transactions_today || 0}
            </p>
            <p className="mt-1 text-xs text-[#5C7265]">68% QRIS Dinamis • 32% Tunai</p>
          </div>

          <div className="rounded-2xl border-2 border-[#B7D5F0] bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-bold text-[#1D4ED8]">
              <span>Booking &amp; Reservasi</span>
              <Calendar className="h-4 w-4" />
            </div>
            <p className="tabular-nums font-display mt-2 text-3xl font-extrabold">
              {summary?.active_bookings_today || 0}
            </p>
            <p className="mt-1 text-xs text-[#2563EB]">DP terkonfirmasi &amp; pre-order aktif</p>
          </div>

          <div className="rounded-2xl border-2 border-[#F3BFC2] bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-bold text-[#DC2626]">
              <span>Peringatan Stok Kritis</span>
              <AlertTriangle className="h-4 w-4" />
            </div>
            <p className="tabular-nums font-display mt-2 text-3xl font-extrabold text-[#DC2626]">
              {summary?.critical_stock_alerts || 0} Bahan
            </p>
            <Link
              href="/dashboard/inventory"
              className="mt-1 inline-block text-xs font-bold text-[#EE6C4D] underline"
            >
              Kelola &amp; restock sekarang →
            </Link>
          </div>
        </section>

        {/* Charts Row */}
        <section className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5 lg:col-span-7">
            <h2 className="font-display text-lg font-extrabold">
              Perbandingan Omzet per Cabang
            </h2>
            <div className="mt-5 space-y-4">
              {summary?.branch_performances.map((b) => {
                const pct = Math.max(10, Math.round((b.revenue_today / maxBranchRevenue) * 100));
                return (
                  <div key={b.branch_id}>
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>
                        {b.branch_name}{" "}
                        <span className="font-normal text-[#5C7265]">({b.city})</span>
                      </span>
                      <span className="tabular-nums font-extrabold">
                        {formatRp(b.revenue_today)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-3.5 w-full overflow-hidden rounded-full bg-[#E5F3E7]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#5D9668] to-[#EE6C4D]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5 lg:col-span-5">
            <h2 className="font-display text-lg font-extrabold">Tren Jam Ramai</h2>
            <div className="mt-6 flex h-44 items-end justify-between gap-2.5 px-2">
              {summary?.peak_hours.map((pt) => {
                const hPct = Math.max(15, Math.round((pt.orders / maxPeakOrders) * 100));
                const isPeak = pt.orders === maxPeakOrders;
                return (
                  <div key={pt.hour} className="flex flex-1 flex-col items-center gap-1.5">
                    <span className="tabular-nums text-[10px] font-bold text-[#5C7265]">
                      {pt.orders}
                    </span>
                    <div className="flex h-32 w-full items-end">
                      <div
                        className={`w-full rounded-t-xl ${
                          isPeak ? "bg-[#EE6C4D]" : "bg-[#5D9668]"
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

        {/* Bottom Tables: Branch Status + Top 5 + Audit Log */}
        <section className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#DCE7DD] bg-white p-4 sm:p-5 lg:col-span-7">
            <h2 className="font-display text-lg font-extrabold">
              Status Operasional Cabang Hari Ini
            </h2>

            {/* Mobile Cards */}
            <div className="mt-4 space-y-2.5 sm:hidden">
              {summary?.branch_performances.map((b) => (
                <div
                  key={b.branch_id}
                  className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-extrabold">{b.branch_name}</p>
                    <span className="rounded-full bg-[#E5F3E7] px-2 py-0.5 text-[10px] font-bold text-[#2F855A]">
                      {b.is_open ? "BUKA" : "TUTUP"}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5C7265]">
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
                  <tr className="border-b border-[#DCE7DD] text-[11px] uppercase text-[#5C7265]">
                    <th className="pb-2.5">Cabang</th>
                    <th className="pb-2.5">Status</th>
                    <th className="pb-2.5">Kasir</th>
                    <th className="pb-2.5 text-right">Penjualan</th>
                    <th className="pb-2.5 text-center">Meja</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE7DD]">
                  {summary?.branch_performances.map((b) => (
                    <tr key={b.branch_id}>
                      <td className="py-3 font-bold">
                        {b.branch_name}
                        <span className="block text-[11px] font-normal text-[#5C7265]">{b.city}</span>
                      </td>
                      <td className="py-3">
                        <span className="rounded-full bg-[#E5F3E7] px-2.5 py-0.5 text-[10px] font-bold text-[#2F855A]">
                          {b.is_open ? "BUKA" : "TUTUP"}
                        </span>
                      </td>
                      <td className="py-3 text-[#5C7265]">{b.active_cashier}</td>
                      <td className="tabular-nums py-3 text-right font-extrabold">
                        {formatRp(b.revenue_today)}
                      </td>
                      <td className="tabular-nums py-3 text-center">
                        {b.occupied_tables}/{b.total_tables}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-[#DCE7DD] bg-white p-5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">Audit Log Keamanan</h2>
              <CreditCard className="h-4 w-4 text-[#5D9668]" />
            </div>
            <div className="mt-4 space-y-2.5">
              {summary?.recent_audit_logs.slice(0, 6).map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold">{log.actor_name}</span>
                    <span className="tabular-nums text-[10px] text-[#5C7265]">
                      {formatTimeWib(log.created_at)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#5C7265]">{log.details}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
