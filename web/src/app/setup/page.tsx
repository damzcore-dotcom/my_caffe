"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Coffee,
  KeyRound,
  Lock,
  ShieldCheck,
  Store,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { saveStoredSession, type StoredSession } from "@/lib/auth";

interface SetupStatus {
  needs_setup: boolean;
  has_owner: boolean;
  cafe_name: string;
}

export default function InitialSetupWizardPage() {
  const router = useRouter();
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const [setupToken, setSetupToken] = useState("");
  const [cafeName, setCafeName] = useState("");
  const [branchName, setBranchName] = useState("Cabang Utama");
  const [city, setCity] = useState("Purwakarta");
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [ownerPin, setOwnerPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<SetupStatus>("/setup/status")
      .then((res) => setStatus(res))
      .catch(() => setStatus({ needs_setup: false, has_owner: true, cafe_name: "Kafe" }))
      .finally(() => setLoading(false));
  }, []);

  async function handleBootstrap(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<StoredSession>("/setup/bootstrap-owner", {
        method: "POST",
        body: JSON.stringify({
          setup_token: setupToken.trim(),
          cafe_name: cafeName.trim(),
          branch_name: branchName.trim(),
          city: city.trim(),
          owner_name: ownerName.trim(),
          owner_email: ownerEmail.trim(),
          owner_password: ownerPassword,
          owner_pin: ownerPin.trim(),
        }),
      });
      saveStoredSession(res);
      router.replace("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menyelesaikan setup awal"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#E5F3E7] via-[#FDFCF6] to-[#FEF5D4] p-4">
      <div className="w-full max-w-xl rounded-3xl border-2 border-[#B8DABF] bg-white p-7 text-[#1F3A2B] shadow-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#5D9668] text-white shadow-xs">
            <Coffee className="h-6 w-6" />
          </div>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#5D9668]">
              Setup Awal Coffee Shop Baru
            </p>
            <h1 className="font-display text-2xl font-extrabold">
              Aktivasi Akun Owner Pertama
            </h1>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm font-bold text-[#5C7265]">
            Memeriksa status instalasi sistem...
          </div>
        ) : !status?.needs_setup ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-2xl border-2 border-[#B8DABF] bg-[#E5F3E7]/70 p-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#2F855A]" />
                <div>
                  <h2 className="font-display text-base font-extrabold text-[#1F3A2B]">
                    Sistem Sudah Diaktifkan &amp; Halaman Setup Terkunci Permanen
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#5C7265]">
                    Akun Owner untuk <strong>{status?.cafe_name}</strong> sudah terdaftar. Demi keamanan, halaman setup awal otomatis terkunci sehingga tidak dapat disalahgunakan oleh orang luar.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-4 text-xs text-[#5C7265]">
              <p className="font-extrabold text-[#1F3A2B]">
                Ingin menginstal sistem ini untuk Coffee Shop baru?
              </p>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                <li>
                  Atur <code>FRESH_INSTALL=true</code> dan <code>INITIAL_SETUP_TOKEN</code> di file <code>.env</code> server baru.
                </li>
                <li>
                  Nyalakan server lokal — token setup satu kali pakai akan tampil di terminal server.
                </li>
                <li>
                  Buka <code>/setup</code> dari komputer lokal kafe untuk membuat Owner pertama tanpa kata sandi default.
                </li>
              </ol>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/login"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#5D9668] px-5 py-3 text-xs font-extrabold text-white hover:bg-[#477A52]"
              >
                <Lock className="h-4 w-4" />
                Masuk ke Portal Staf
              </Link>
              <Link
                href="/"
                className="inline-flex items-center justify-center rounded-xl border border-[#DCE7DD] bg-white px-4 py-3 text-xs font-bold text-[#1F3A2B] hover:bg-[#E5F3E7]"
              >
                Kembali ke Beranda
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleBootstrap} className="mt-5 space-y-4 text-xs">
            <div className="flex items-start gap-2 rounded-2xl border border-[#F5DF98] bg-[#FEF5D4] p-3.5 text-[11px] font-semibold text-[#92400E]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Masukkan <strong>One-Time Setup Token</strong> yang muncul di terminal server lokal Anda. Setelah akun Owner dibuat, halaman ini akan terkunci permanen.
              </span>
            </div>

            <label className="block font-bold">
              One-Time Setup Token (dari terminal server / .env) *
              <input
                required
                value={setupToken}
                onChange={(e) => setSetupToken(e.target.value)}
                placeholder="SETUP-XXXXXXXXXXXX"
                className="mt-1 w-full rounded-xl border-2 border-[#B8DABF] bg-[#FDFCF6] px-3.5 py-2.5 font-mono text-sm font-bold uppercase"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="font-bold sm:col-span-3">
                Nama Coffee Shop / Brand *
                <div className="relative mt-1">
                  <Store className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5D9668]" />
                  <input
                    required
                    value={cafeName}
                    onChange={(e) => setCafeName(e.target.value)}
                    placeholder="Contoh: Kopi Pagi Nusantara"
                    className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] py-2 pl-9 pr-3"
                  />
                </div>
              </label>
              <label className="font-bold sm:col-span-2">
                Nama Cabang Utama *
                <input
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Kota *
                <input
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
            </div>

            <div className="grid gap-3 border-t border-[#DCE7DD] pt-4 sm:grid-cols-2">
              <label className="font-bold">
                Nama Lengkap Owner *
                <input
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Nama Pemilik Kafe"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Email Owner *
                <input
                  required
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="owner@kafeanda.id"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Kata Sandi Kuat (Min. 8 karakter) *
                <input
                  required
                  minLength={8}
                  type="password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Kombinasi huruf, angka, simbol"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
              <label className="font-bold">
                PIN Otorisasi Owner (4–6 digit angka) *
                <input
                  required
                  type="password"
                  inputMode="numeric"
                  minLength={4}
                  maxLength={6}
                  value={ownerPin}
                  onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="Contoh: 7391"
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-mono"
                />
              </label>
            </div>

            {error && (
              <div className="rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] px-3.5 py-2.5 font-bold text-[#DC2626]">
                {error}
              </div>
            )}

            <button
              disabled={submitting}
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#EE6C4D] py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-[#DC5A3B] disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {submitting
                ? "Mengaktifkan Sistem..."
                : "Buat Owner Pertama & Kunci Setup"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
