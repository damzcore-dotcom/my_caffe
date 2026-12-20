"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Lock, Mail, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useCafeBrand } from "@/lib/brand";
import { CafeBrandLogo } from "@/components/CafeBrandLogo";
import {
  canRoleAccessPath,
  getDefaultRouteForRole,
  saveStoredSession,
  type StoredSession,
} from "@/lib/auth";

function StaffLoginForm() {
  const router = useRouter();
  const brand = useCafeBrand();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  const [mode, setMode] = useState<"email" | "pin">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const payload =
        mode === "pin"
          ? { cashier_pin: pin.trim() }
          : { email: email.trim(), password };

      const res = await apiFetch<StoredSession>("/auth/login", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      saveStoredSession(res);
      const target =
        nextPath && canRoleAccessPath(res.user.role, nextPath)
          ? nextPath
          : getDefaultRouteForRole(res.user.role);
      router.replace(target);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal masuk. Periksa kredensial Anda."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#E5F3E7] via-[#FDFCF6] to-[#FEF5D4] p-4">
      <div className="w-full max-w-md rounded-3xl border-2 border-[#B8DABF] bg-white p-7 text-[#1F3A2B] shadow-xl">
        <div className="flex items-center gap-3">
          <CafeBrandLogo
            logoUrl={brand.logo_url}
            cafeName={brand.name}
            size="lg"
            variant="matcha"
          />
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#5D9668]">
              CMS • Portal Internal Staf &amp; Admin
            </p>
            <h1 className="font-display truncate text-2xl font-extrabold text-[#1F3A2B]">
              {brand.name}
            </h1>
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[#5C7265]">
          Masuk untuk mengakses Kasir POS, Layar Dapur KDS, Manajemen Meja, atau Panel Pengaturan Admin &amp; Owner.
        </p>

        <div className="mt-5 grid grid-cols-2 rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-1.5 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setMode("email");
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 transition ${
              mode === "email"
                ? "bg-[#5D9668] text-white shadow-xs"
                : "text-[#5C7265] hover:text-[#1F3A2B]"
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            Email &amp; Sandi
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("pin");
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 transition ${
              mode === "pin"
                ? "bg-[#5D9668] text-white shadow-xs"
                : "text-[#5C7265] hover:text-[#1F3A2B]"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            PIN Cepat Staf
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === "email" ? (
            <>
              <label className="block text-xs font-bold">
                Email Staf / Owner
                <input
                  required
                  type="email"
                  placeholder="owner@kopibotani.id"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-sm focus:border-[#5D9668] focus:outline-none"
                />
              </label>

              <label className="block text-xs font-bold">
                Kata Sandi
                <input
                  required
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-sm focus:border-[#5D9668] focus:outline-none"
                />
              </label>
            </>
          ) : (
            <label className="block text-xs font-bold">
              PIN 4 Digit (Kasir / Dapur / Manajer / Owner)
              <input
                required
                type="password"
                inputMode="numeric"
                maxLength={4}
                placeholder="••••"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="tabular-nums mt-1.5 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-4 py-3 text-center text-2xl font-extrabold tracking-[0.5em] focus:border-[#5D9668] focus:outline-none"
              />
            </label>
          )}

          {error && (
            <div className="rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] px-3.5 py-2.5 text-xs font-bold text-[#DC2626]">
              {error}
            </div>
          )}

          <button
            disabled={loading}
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#EE6C4D] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#DC5A3B] disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            {loading ? "Memverifikasi..." : "Masuk ke Sistem Internal"}
          </button>
        </form>

        <div className="mt-6 rounded-2xl border border-[#B8DABF] bg-[#E5F3E7]/60 p-4 text-[11px] text-[#1F3A2B]">
          <p className="flex items-center gap-1.5 font-extrabold text-[#477A52]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Keamanan Portal Internal Aktif
          </p>
          <p className="mt-1.5 leading-relaxed text-[#5C7265]">
            Akses dilindungi enkripsi kata sandi, token JWT (HS256), pembatasan percobaan login (anti brute-force), dan pemisahan hak peran (Owner, Manajer, Kasir, Dapur). Hubungi Owner / Manajer Cabang jika lupa kredensial.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function StaffLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#E5F3E7]" />}>
      <StaffLoginForm />
    </Suspense>
  );
}
