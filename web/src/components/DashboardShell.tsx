"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChefHat,
  Coffee,
  CreditCard,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Package,
  Palette,
  Receipt,
  Settings,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { getRoleLabel, type StoredSession } from "@/lib/auth";

interface DashboardShellProps {
  session: StoredSession;
  onLogout: () => void;
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

const ADMIN_NAV = [
  { href: "/dashboard", label: "Ringkasan Owner", icon: LayoutDashboard },
  { href: "/dashboard/landing", label: "Tampilan Landing Page", icon: Palette },
  { href: "/dashboard/menus", label: "Kelola Menu & Harga", icon: UtensilsCrossed },
  { href: "/dashboard/inventory", label: "Kelola Stok Bahan", icon: Package },
  { href: "/dashboard/tables", label: "Denah Meja & Booking", icon: MapPin },
  { href: "/dashboard/receipt", label: "Tampilan Struk", icon: Receipt },
  { href: "/dashboard/settings", label: "Pengaturan & Payment", icon: Settings },
  { href: "/pos", label: "Layar Kasir (POS)", icon: CreditCard },
  { href: "/kds", label: "Layar Dapur (KDS)", icon: ChefHat },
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-[#FDFCF6] text-[#1F3A2B]">
      {/* Desktop Vibrant Matcha Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#B8DABF] bg-[#E5F3E7] lg:flex">
        <div className="flex items-center gap-3 border-b border-[#B8DABF] bg-[#5D9668] px-5 py-4 text-white">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#477A52] shadow-xs">
            <Coffee className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-base font-extrabold leading-tight">
              Pendopo Coffee
            </p>
            <p className="text-[11px] font-medium text-[#E5F3E7]">
              Purwakarta • Admin
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3 text-sm font-semibold">
          {ADMIN_NAV.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 transition ${
                  active
                    ? "bg-[#5D9668] text-white shadow-xs"
                    : "text-[#1F3A2B] hover:bg-white/75"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-white" : "text-[#477A52]"}`} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2.5 border-t border-[#B8DABF] p-4">
          <div className="flex items-center gap-3 rounded-xl border border-[#B8DABF] bg-white p-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EE6C4D] text-xs font-extrabold text-white">
              {session.user.full_name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#1F3A2B]">
                {session.user.full_name}
              </p>
              <p className="truncate text-[11px] text-[#5C7265]">
                {getRoleLabel(session.user.role)}
              </p>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] py-2 text-xs font-bold text-[#DC2626] transition hover:brightness-95"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Full Admin Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-[#1F3A2B]/60 backdrop-blur-xs"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-[#E5F3E7] shadow-2xl">
            <div className="flex items-center justify-between bg-[#5D9668] px-4 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#477A52]">
                  <Coffee className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-display text-sm font-extrabold">Pendopo Coffee</p>
                  <p className="text-[11px] text-[#E5F3E7]">{session.user.full_name}</p>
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

            <nav className="flex-1 space-y-1 overflow-y-auto p-3 text-sm font-semibold">
              {ADMIN_NAV.map(({ href, label, icon: Icon }) => {
                const active =
                  href === "/dashboard"
                    ? pathname === "/dashboard"
                    : pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 transition ${
                      active
                        ? "bg-[#5D9668] text-white shadow-xs"
                        : "text-[#1F3A2B] hover:bg-white/75"
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? "text-white" : "text-[#477A52]"}`} />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="border-t border-[#B8DABF] p-4">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLogout();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] py-2.5 text-xs font-bold text-[#DC2626]"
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
        <header className="sticky top-0 z-20 border-b border-[#DCE7DD] bg-white/95 px-4 py-3.5 backdrop-blur-xs sm:px-6 sm:py-4">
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
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#5D9668] sm:text-[11px]">
                  Pendopo Coffee Admin
                </p>
                <h1 className="font-display truncate text-lg font-extrabold text-[#1F3A2B] sm:text-2xl">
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

          {/* Mobile Quick Scroll Pills (All Dashboard Tabs) */}
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
            {ADMIN_NAV.slice(0, 7).map(({ href, label }) => {
              const active =
                href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-bold ${
                    active
                      ? "bg-[#5D9668] text-white"
                      : "bg-[#E5F3E7] text-[#1F3A2B]"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
