"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Coffee, KeyRound, Lock, Mail, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  canRoleAccessPath,
  getDefaultRouteForRole,
  saveStoredSession,
  type StoredSession,
} from "@/lib/auth";

function StaffLoginForm() {
  const router = useRouter();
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
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#5D9668] text-white shadow-xs">
            <Coffee className="h-6 w-6" />
          </div>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#5D9668]">
              Portal Internal Staf &amp; Admin
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#1F3A2B]">
              Pendopo Coffee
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
            Akun Demo (Peran Terpisah)
          </p>
          <ul className="mt-2 space-y-1 text-[#5C7265]">
            <li>
              • <strong className="text-[#1F3A2B]">Owner &amp; Pengaturan:</strong> <code>owner@kopibotani.id</code> / <code>password123</code> (PIN <code>9999</code>)
            </li>
            <li>
              • <strong className="text-[#1F3A2B]">Manajer Cabang:</strong> <code>manajer@kopibotani.id</code> (PIN <code>1122</code>)
            </li>
            <li>
              • <strong className="text-[#1F3A2B]">Kasir POS:</strong> <code>kasir@kopibotani.id</code> (PIN <code>1234</code>)
            </li>
            <li>
              • <strong className="text-[#1F3A2B]">Dapur KDS:</strong> <code>dapur@kopibotani.id</code> (PIN <code>5678</code>)
            </li>
          </ul>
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
