"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ChefHat,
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
    shortLabel?: string;
    icon: typeof LayoutDashboard;
    moduleKey?: keyof import("@/lib/types").EnabledModules;
  }>;
}> = [
  {
    group: "Utama",
    items: [
      { href: "/dashboard", label: "Ringkasan", shortLabel: "Ringkasan", icon: LayoutDashboard },
      { href: "/dashboard/reports", label: "Laporan Keuangan", shortLabel: "Laporan", icon: BarChart3 },
      { href: "/dashboard/employees", label: "Karyawan & Gaji", shortLabel: "Karyawan", icon: IdCard, moduleKey: "hr_payroll" },
      { href: "/dashboard/tables", label: "Denah Meja", shortLabel: "Meja", icon: MapPin },
    ],
  },
  {
    group: "Katalog & Konten",
    items: [
      { href: "/dashboard/menus", label: "Menu & Harga", shortLabel: "Menu", icon: UtensilsCrossed },
      { href: "/dashboard/recipes", label: "Resep & HPP", shortLabel: "Resep", icon: BookOpen, moduleKey: "recipes_bom" },
      { href: "/dashboard/inventory", label: "Stok Bahan", shortLabel: "Stok", icon: Package },
      { href: "/dashboard/landing", label: "Landing Page", shortLabel: "Landing", icon: Palette },
      { href: "/dashboard/facilities", label: "Fasilitas & Karaoke", shortLabel: "Fasilitas", icon: Mic, moduleKey: "facilities" },
      { href: "/dashboard/events", label: "Event & Acara", shortLabel: "Event", icon: Music, moduleKey: "events" },
    ],
  },
  {
    group: "Konfigurasi",
    items: [
      { href: "/dashboard/users", label: "User & Staf", shortLabel: "User", icon: Users },
      { href: "/dashboard/devices", label: "Perangkat POS/KDS", shortLabel: "Perangkat", icon: Smartphone },
      { href: "/dashboard/receipt", label: "Format Struk", shortLabel: "Struk", icon: Receipt },
      { href: "/dashboard/settings", label: "Pengaturan", shortLabel: "Pengaturan", icon: Settings },
    ],
  },
  {
    group: "Operasional Live",
    items: [
      { href: "/pos", label: "Kasir (POS)", shortLabel: "POS", icon: CreditCard },
      { href: "/kds", label: "Dapur (KDS)", shortLabel: "KDS", icon: ChefHat },
      { href: "/display", label: "Display TV", shortLabel: "TV", icon: Monitor, moduleKey: "display_tv" },
      { href: "/attendance", label: "Portal Absensi", shortLabel: "Absen", icon: Fingerprint, moduleKey: "hr_payroll" },
    ],
  },
];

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

  const visibleMobileQuickNav = visibleNavGroups
    .filter((g) => g.group !== "Operasional Live")
    .flatMap((g) => g.items);

  const initials = session.user.full_name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "OW";

  return (
    <div className="flex min-h-screen overflow-x-clip bg-[#F8FAF6] text-[#1F3A2B]">
      {/* Desktop Editorial Minimalist Sidebar (Option A — Theme Harmonized) */}
      <aside className="sticky top-0 hidden h-screen w-[252px] shrink-0 flex-col border-r border-[#DCE7DD] bg-white lg:flex">
        {/* Brand Identity Header */}
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-[#DCE7DD] px-4">
          <CafeBrandLogo
            logoUrl={brand.logo_url}
            cafeName={brand.name}
            size="sm"
            variant="matcha"
          />
          <div className="min-w-0 flex-1">
            <p className="font-display truncate text-sm font-bold tracking-tight text-[#1F3A2B]">
              {brand.name}
            </p>
            <p className="truncate text-[11px] font-medium text-[#5C7265]">
              CMS Manajemen Kafe
            </p>
          </div>
        </div>

        {/* Grouped Navigation */}
        <nav
          aria-label="Navigasi Manajemen"
          className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
        >
          {visibleNavGroups.map((section) => (
            <div key={section.group}>
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#5C7265]/70">
                {section.group}
              </p>
              <div className="space-y-0.5">
                {section.items.map(({ href, label, icon: Icon }) => {
                  const active = isActive(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      className={`group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors ${
                        active
                          ? "bg-[#E5F3E7] font-semibold text-[#1F3A2B]"
                          : "font-medium text-[#5C7265] hover:bg-[#FDFCF6] hover:text-[#1F3A2B]"
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r-full bg-[#5D9668]"
                        />
                      )}
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          active
                            ? "text-[#477A52]"
                            : "text-[#5C7265] group-hover:text-[#1F3A2B]"
                        }`}
                        strokeWidth={active ? 2 : 1.75}
                      />
                      <span className="truncate">{label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Compact Account Footer */}
        <div className="shrink-0 border-t border-[#DCE7DD] p-3">
          <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#DCE7DD] bg-[#E5F3E7] text-[11px] font-bold text-[#477A52]">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[#1F3A2B]">
                {session.user.full_name}
              </p>
              <p className="truncate text-[11px] text-[#5C7265]">
                {getRoleLabel(session.user.role)}
              </p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Keluar Akun"
              aria-label="Keluar Akun"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#5C7265] transition-colors hover:bg-[#FCE4E4] hover:text-[#DC2626]"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-[#1F3A2B]/60 backdrop-blur-xs"
          />
          <aside className="relative z-10 flex h-full w-[280px] max-w-[85vw] flex-col border-r border-[#DCE7DD] bg-white shadow-xl">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#DCE7DD] px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <CafeBrandLogo
                  logoUrl={brand.logo_url}
                  cafeName={brand.name}
                  size="sm"
                  variant="matcha"
                />
                <div className="min-w-0">
                  <p className="font-display truncate text-sm font-bold text-[#1F3A2B]">
                    {brand.name}
                  </p>
                  <p className="truncate text-[11px] text-[#5C7265]">
                    {session.user.full_name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup Menu"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DCE7DD] text-[#5C7265] transition-colors hover:bg-[#FDFCF6] hover:text-[#1F3A2B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
              {visibleNavGroups.map((section) => (
                <div key={section.group}>
                  <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#5C7265]/70">
                    {section.group}
                  </p>
                  <div className="space-y-0.5">
                    {section.items.map(({ href, label, icon: Icon }) => {
                      const active = isActive(href);
                      return (
                        <Link
                          key={href}
                          href={href}
                          onClick={() => setMobileMenuOpen(false)}
                          className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                            active
                              ? "bg-[#E5F3E7] font-semibold text-[#1F3A2B]"
                              : "font-medium text-[#5C7265] hover:bg-[#FDFCF6] hover:text-[#1F3A2B]"
                          }`}
                        >
                          {active && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-[#5D9668]"
                            />
                          )}
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? "text-[#477A52]" : "text-[#5C7265]"
                            }`}
                            strokeWidth={active ? 2 : 1.75}
                          />
                          <span className="truncate">{label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>

            <div className="shrink-0 border-t border-[#DCE7DD] p-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLogout();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] py-2.5 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#FCE4E4]"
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
        <header className="sticky top-0 z-20 border-b border-[#DCE7DD] bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-3.5">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka Menu Navigasi"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7] lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-medium text-[#5C7265]">
                  {brand.name}
                </p>
                <h1 className="font-display truncate text-base font-bold tracking-tight text-[#1F3A2B] sm:text-xl">
                  {title}
                </h1>
                {subtitle && (
                  <p className="mt-0.5 hidden truncate text-xs text-[#5C7265] sm:block">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            {headerRight && (
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                {headerRight}
              </div>
            )}
          </div>

          {/* Mobile Compact Section Tabs — Strictly Synced with Active CMS Modules */}
          <div className="flex items-center gap-1 overflow-x-auto border-t border-[#DCE7DD]/60 px-4 py-1.5 lg:hidden">
            {visibleMobileQuickNav.map(({ href, label, shortLabel }) => {
              const active = isActive(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs transition-colors ${
                    active
                      ? "bg-[#E5F3E7] font-semibold text-[#1F3A2B]"
                      : "font-medium text-[#5C7265] hover:text-[#1F3A2B]"
                  }`}
                >
                  {shortLabel || label}
                </Link>
              );
            })}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 sm:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
