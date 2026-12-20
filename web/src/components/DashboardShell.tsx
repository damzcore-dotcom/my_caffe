"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ChefHat,
  Coffee,
  CreditCard,
  Fingerprint,
  IdCard,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Mic,
  Monitor,
  Music,
  Package,
  Palette,
  Receipt,
  Settings,
  Smartphone,
  Sparkles,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { getRoleLabel, type StoredSession } from "@/lib/auth";
import { useCafeBrand } from "@/lib/brand";
import { CafeBrandLogo } from "@/components/CafeBrandLogo";

interface DashboardShellProps {
  session: StoredSession;
  onLogout: () => void;
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_GROUPS: Array<{
  group: string;
  items: Array<{
    href: string;
    label: string;
    icon: typeof LayoutDashboard;
    moduleKey?: keyof import("@/lib/types").EnabledModules;
  }>;
}> = [
  {
    group: "Utama",
    items: [
      { href: "/dashboard", label: "Ringkasan Owner", icon: LayoutDashboard },
      { href: "/dashboard/reports", label: "Laporan Keuangan (P&L)", icon: BarChart3 },
      { href: "/dashboard/employees", label: "Karyawan, Absen & Gaji", icon: IdCard, moduleKey: "hr_payroll" },
      { href: "/dashboard/tables", label: "Denah & Layout Meja", icon: MapPin },
    ],
  },
  {
    group: "Katalog & Konten",
    items: [
      { href: "/dashboard/landing", label: "Tampilan Landing Page", icon: Palette },
      { href: "/dashboard/facilities", label: "Fasilitas & Karaoke", icon: Mic, moduleKey: "facilities" },
      { href: "/dashboard/events", label: "Event & Live Music", icon: Music, moduleKey: "events" },
      { href: "/dashboard/menus", label: "Kelola Menu & Harga", icon: UtensilsCrossed },
      { href: "/dashboard/recipes", label: "Resep & HPP (BOM)", icon: BookOpen, moduleKey: "recipes_bom" },
      { href: "/dashboard/inventory", label: "Kelola Stok Bahan", icon: Package },
    ],
  },
  {
    group: "Konfigurasi",
    items: [
      { href: "/dashboard/users", label: "Pengaturan User & Staf", icon: Users },
      { href: "/dashboard/devices", label: "Kunci Perangkat POS/KDS", icon: Smartphone },
      { href: "/dashboard/receipt", label: "Tampilan Struk", icon: Receipt },
      { href: "/dashboard/settings", label: "Pengaturan & Payment", icon: Settings },
    ],
  },
  {
    group: "Operasional Live",
    items: [
      { href: "/pos", label: "Layar Kasir (POS)", icon: CreditCard },
      { href: "/kds", label: "Layar Dapur (KDS)", icon: ChefHat },
      { href: "/display", label: "Display Menu TV", icon: Monitor, moduleKey: "display_tv" },
      { href: "/attendance", label: "Portal Absen & Slip Gaji", icon: Fingerprint, moduleKey: "hr_payroll" },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function DashboardShell({
  session,
  onLogout,
  title,
  subtitle,
  headerRight,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const brand = useCafeBrand();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isActive = (href: string) =>
    href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);

  const visibleNavGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter(
      (it) => !it.moduleKey || brand.modules[it.moduleKey] !== false
    ),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="flex min-h-screen overflow-x-clip bg-[#F8FAF6] text-[#1F3A2B]">
      {/* Desktop Vibrant Matcha Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[268px] shrink-0 flex-col border-r border-[#CBE2CF] bg-gradient-to-b from-[#E8F5EA] via-[#E5F3E7] to-[#DCEEE0] lg:flex">
        {/* Brand Header */}
        <div className="relative overflow-hidden border-b border-[#477A52]/20 bg-gradient-to-br from-[#477A52] via-[#5D9668] to-[#52895D] px-5 py-4 text-white shadow-sm">
          <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-white/10 blur-xl" />
          <div className="relative flex items-center gap-3">
            <CafeBrandLogo
              logoUrl={brand.logo_url}
              cafeName={brand.name}
              size="md"
              variant="light"
            />
            <div className="min-w-0">
              <p className="font-display truncate text-base font-extrabold leading-tight tracking-tight">
                {brand.name}
              </p>
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E5F3E7]">
                <Sparkles className="h-3 w-3 text-[#FEF5D4]" />
                CMS • Caffe Management System
              </p>
            </div>
          </div>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
          {visibleNavGroups.map((section) => (
            <div key={section.group}>
              <p className="mb-1.5 px-3 text-[10px] font-extrabold uppercase tracking-widest text-[#477A52]/80">
                {section.group}
              </p>
              <div className="space-y-1 text-[13px] font-bold">
                {section.items.map(({ href, label, icon: Icon }) => {
                  const active = isActive(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      className={`group flex items-center justify-between rounded-xl px-3 py-2.5 transition-all ${
                        active
                          ? "bg-[#5D9668] text-white shadow-sm shadow-[#5D9668]/30"
                          : "text-[#1F3A2B] hover:bg-white/80 hover:shadow-2xs"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                            active
                              ? "bg-white/20 text-white"
                              : "bg-white/75 text-[#477A52] group-hover:bg-[#E5F3E7]"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="truncate">{label}</span>
                      </span>
                      {active && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[#FEF5D4]" />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Profile & Logout Card */}
        <div className="space-y-2.5 border-t border-[#CBE2CF] bg-white/45 p-3.5 backdrop-blur-xs">
          <div className="flex items-center gap-3 rounded-2xl border border-[#CBE2CF] bg-white p-2.5 shadow-2xs">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#EE6C4D] to-[#DC5A3B] text-xs font-extrabold text-white shadow-xs">
              {session.user.full_name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-extrabold text-[#1F3A2B]">
                {session.user.full_name}
              </p>
              <p className="truncate text-[10px] font-bold text-[#5D9668]">
                {getRoleLabel(session.user.role)}
              </p>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] py-2 text-xs font-extrabold text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar Akun
          </button>
        </div>
      </aside>

      {/* Mobile Full Admin Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-[#1F3A2B]/65 backdrop-blur-xs"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-[#E8F5EA] shadow-2xl">
            <div className="flex items-center justify-between bg-gradient-to-r from-[#477A52] to-[#5D9668] px-4 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <CafeBrandLogo
                  logoUrl={brand.logo_url}
                  cafeName={brand.name}
                  size="sm"
                  variant="light"
                />
                <div className="min-w-0">
                  <p className="font-display truncate text-sm font-extrabold">{brand.name}</p>
                  <p className="truncate text-[11px] text-[#E5F3E7]">{session.user.full_name}</p>
                </div>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup Menu"
                className="rounded-lg bg-white/20 p-1.5 text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-4 overflow-y-auto p-3">
              {visibleNavGroups.map((section) => (
                <div key={section.group}>
                  <p className="mb-1 px-2.5 text-[10px] font-extrabold uppercase tracking-widest text-[#477A52]/80">
                    {section.group}
                  </p>
                  <div className="space-y-1 text-sm font-bold">
                    {section.items.map(({ href, label, icon: Icon }) => {
                      const active = isActive(href);
                      return (
                        <Link
                          key={href}
                          href={href}
                          onClick={() => setMobileMenuOpen(false)}
                          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 transition ${
                            active
                              ? "bg-[#5D9668] text-white shadow-xs"
                              : "text-[#1F3A2B] hover:bg-white/80"
                          }`}
                        >
                          <Icon
                            className={`h-4 w-4 ${active ? "text-white" : "text-[#477A52]"}`}
                          />
                          <span>{label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>

            <div className="border-t border-[#CBE2CF] p-4">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLogout();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] py-2.5 text-xs font-extrabold text-[#DC2626]"
              >
                <LogOut className="h-4 w-4" />
                Keluar ({getRoleLabel(session.user.role)})
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-[#DCE7DD] bg-white/90 px-4 py-3.5 shadow-[0_6px_24px_-12px_rgba(31,58,43,0.12)] backdrop-blur-xl sm:px-6 sm:py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka Menu Admin"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B] lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E5F3E7] px-2 py-0.5 text-[10px] font-extrabold text-[#2F855A]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2F855A]" />
                    Live
                  </span>
                  <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5D9668] sm:text-[11px]">
                    Pendopo Coffee Admin
                  </p>
                </div>
                <h1 className="font-display mt-0.5 truncate text-lg font-extrabold tracking-tight text-[#1F3A2B] sm:text-2xl">
                  {title}
                </h1>
                {subtitle && (
                  <p className="mt-0.5 hidden text-xs text-[#5C7265] sm:block">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            {headerRight && (
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                {headerRight}
              </div>
            )}
          </div>

          {/* Mobile Quick Scroll Pills */}
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
            {ALL_NAV_ITEMS.slice(0, 7).map(({ href, label }) => {
              const active = isActive(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                    active
                      ? "bg-[#5D9668] text-white shadow-2xs"
                      : "bg-[#E5F3E7] text-[#1F3A2B]"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
