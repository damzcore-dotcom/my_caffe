"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, Lock, ShieldCheck, Smartphone, Tablet } from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  clearStoredDevice,
  getStoredDevice,
  saveStoredDevice,
} from "@/lib/device";

interface VerifyResponse {
  device_lock_enabled: boolean;
  authorized: boolean;
  device_name?: string | null;
  scope?: string | null;
}

interface PairResponse {
  ok: boolean;
  device_id: string;
  device_name: string;
  scope: string;
  device_token: string;
}

interface DeviceGateProps {
  requiredScope: "pos" | "kds";
  areaLabel: string;
  children: React.ReactNode;
}

export function DeviceGate({
  requiredScope,
  areaLabel,
  children,
}: DeviceGateProps) {
  const [checking, setChecking] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [pairingCode, setPairingCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pairedInfo, setPairedInfo] = useState<string | null>(null);

  const checkDevice = useCallback(async () => {
    try {
      const res = await apiFetch<VerifyResponse>("/devices/verify");
      if (!res.device_lock_enabled) {
        setAllowed(true);
        return;
      }
      const scopeOk =
        res.scope === "both" || res.scope === requiredScope;
      if (res.authorized && scopeOk) {
        setPairedInfo(res.device_name || getStoredDevice()?.device_name || null);
        setAllowed(true);
      } else {
        if (!res.authorized && getStoredDevice()) {
          clearStoredDevice();
        }
        setAllowed(false);
      }
    } catch {
      // Allow graceful fallback if backend is restarting
      setAllowed(true);
    } finally {
      setChecking(false);
    }
  }, [requiredScope]);

  const submitPairingCode = useCallback(
    async (rawCode: string) => {
      const clean = rawCode.trim().toUpperCase();
      if (!clean) return;
      setSubmitting(true);
      setError(null);
      try {
        const ua =
          typeof navigator !== "undefined"
            ? navigator.userAgent.slice(0, 100)
            : "Perangkat Kafe";
        const res = await apiFetch<PairResponse>("/devices/pair", {
          method: "POST",
          body: JSON.stringify({
            pairing_code: clean,
            device_fingerprint: ua,
          }),
        });
        saveStoredDevice({
          device_id: res.device_id,
          device_name: res.device_name,
          scope: res.scope,
          device_token: res.device_token,
          paired_at: new Date().toISOString(),
        });
        // Remove ?pair= from URL cleanly
        if (typeof window !== "undefined" && window.location.search.includes("pair=")) {
          const url = new URL(window.location.href);
          url.searchParams.delete("pair");
          window.history.replaceState({}, "", url.toString());
        }
        setPairingCode("");
        await checkDevice();
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : "Kode pairing tidak valid atau kedaluwarsa"
        );
      } finally {
        setSubmitting(false);
      }
    },
    [checkDevice]
  );

  useEffect(() => {
    // Support 1-click pairing link: /pos?pair=PAIR-XXXX-XXXX or /kds?pair=PAIR-XXXX-XXXX
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlCode = params.get("pair");
      if (urlCode) {
        setPairingCode(urlCode.toUpperCase());
        submitPairingCode(urlCode).finally(() => setChecking(false));
        return;
      }
    }
    checkDevice();
  }, [checkDevice, submitPairingCode]);

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FDFCF6] p-6">
        <div className="rounded-2xl border-2 border-[#B8DABF] bg-white px-6 py-5 text-center shadow-sm">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-3 border-[#5D9668] border-t-transparent" />
          <p className="mt-3 text-xs font-extrabold text-[#1F3A2B]">
            Memverifikasi otorisasi perangkat {areaLabel}...
          </p>
        </div>
      </div>
    );
  }

  if (allowed) {
    return (
      <>
        {children}
        {pairedInfo && (
          <div className="pointer-events-none fixed bottom-2 left-2 z-40 hidden items-center gap-1 rounded-full border border-[#B8DABF] bg-[#1F3A2B]/90 px-2.5 py-0.5 text-[10px] font-bold text-[#FEF5D4] shadow-xs lg:inline-flex">
            <ShieldCheck className="h-3 w-3 text-[#86EFAC]" />
            Perangkat Terdaftar: {pairedInfo}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#13261C] via-[#1F3A2B] to-[#2C523D] p-4">
      <div className="w-full max-w-md rounded-3xl border-2 border-[#5D9668] bg-[#FDFCF6] p-7 text-[#1F3A2B] shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#1F3A2B] text-[#FEF5D4]">
            <Lock className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-block rounded-full bg-[#FEF5D4] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#92400E]">
              Kunci Perangkat Aktif
            </span>
            <h1 className="font-display mt-0.5 text-xl font-extrabold">
              Aktivasi Perangkat {areaLabel}
            </h1>
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[#5C7265]">
          Perangkat (PC / Tablet / HP) ini belum terdaftar sebagai perangkat resmi kafe. Masukkan <strong>Kode Pairing 1× Pakai</strong> dari menu <strong>Admin → Kunci Perangkat POS/KDS</strong>.
        </p>

        <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#B8DABF] bg-[#E5F3E7]/70 px-3 py-2 text-[11px] font-semibold text-[#1F3A2B]">
          <Tablet className="h-4 w-4 shrink-0 text-[#477A52]" />
          <Smartphone className="h-4 w-4 shrink-0 text-[#477A52]" />
          <span>
            Setelah aktif 1×, perangkat ini tetap terotorisasi meski IP Wi-Fi / 4G berubah-ubah.
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitPairingCode(pairingCode);
          }}
          className="mt-5 space-y-3"
        >
          <label className="block text-xs font-bold">
            Kode Pairing 1× Pakai
            <input
              required
              value={pairingCode}
              onChange={(e) => setPairingCode(e.target.value.toUpperCase())}
              placeholder="PAIR-XXXX-XXXX"
              className="mt-1.5 w-full rounded-xl border-2 border-[#B8DABF] bg-white px-4 py-3 text-center font-mono text-lg font-extrabold tracking-widest uppercase focus:border-[#5D9668] focus:outline-none"
            />
          </label>

          {error && (
            <div className="rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] px-3.5 py-2.5 text-xs font-bold text-[#DC2626]">
              {error}
            </div>
          )}

          <button
            disabled={submitting}
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#EE6C4D] py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[#DC5A3B] disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            {submitting ? "Memverifikasi Kode..." : "Aktifkan Perangkat Ini"}
          </button>
        </form>

        <div className="mt-4 text-center">
          <Link
            href="/dashboard/devices"
            className="text-xs font-bold text-[#477A52] underline hover:text-[#1F3A2B]"
          >
            Owner? Buat kode pairing di Panel Admin →
          </Link>
        </div>
      </div>
    </div>
  );
}
