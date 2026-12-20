"use client";

import { useState } from "react";
import { CheckCircle2, QrCode, ShieldCheck, X } from "lucide-react";
import { apiFetch, formatRp } from "@/lib/api";
import type { Payment } from "@/lib/types";

interface QrisModalProps {
  payment: Payment;
  orderNumber: string;
  onClose: () => void;
  onPaid: () => void;
}

export function QrisModal({
  payment,
  orderNumber,
  onClose,
  onPaid,
}: QrisModalProps) {
  const [simulating, setSimulating] = useState(false);
  const [paidDone, setPaidDone] = useState(payment.status === "paid");
  const [error, setError] = useState<string | null>(null);

  const seed = payment.external_ref;
  const cells = Array.from({ length: 121 }, (_, idx) => {
    const r = Math.floor(idx / 11);
    const c = idx % 11;
    const isCorner =
      (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
    if (isCorner) return true;
    const code = seed.charCodeAt(idx % seed.length);
    return ((code + idx * 7) % 3) !== 0;
  });

  async function handleSimulatePaid() {
    setSimulating(true);
    setError(null);
    try {
      await apiFetch("/payments/qris/simulate-paid", {
        method: "POST",
        body: JSON.stringify({ external_ref: payment.external_ref }),
      });
      setPaidDone(true);
      onPaid();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memproses webhook");
    } finally {
      setSimulating(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/60 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between border-b border-[#DCE7DD] pb-4">
          <div>
            <span className="inline-block rounded-full bg-[#E5F3E7] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#477A52]">
              QRIS Dinamis • {payment.provider.toUpperCase()}
            </span>
            <h3 className="font-display mt-1 text-xl font-extrabold text-[#1F3A2B]">
              Pembayaran {orderNumber}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#5C7265] hover:bg-[#E5F3E7]"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center">
          {paidDone ? (
            <div className="flex flex-col items-center py-6 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#E5F3E7] text-[#2F855A]">
                <CheckCircle2 className="h-10 w-10" />
              </div>
              <h4 className="font-display mt-4 text-2xl font-extrabold text-[#1F3A2B]">
                Pembayaran Lunas!
              </h4>
              <p className="mt-1 text-sm text-[#5C7265]">
                Webhook HMAC-SHA256 terverifikasi &amp; status tersinkron otomatis ke POS dan Dapur.
              </p>
              <button
                onClick={onClose}
                className="mt-6 w-full rounded-xl bg-[#5D9668] px-5 py-3 text-sm font-bold text-white hover:bg-[#477A52]"
              >
                Selesai
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border-2 border-[#5D9668] bg-white p-4 shadow-sm">
                <div className="grid grid-cols-11 gap-1">
                  {cells.map((filled, idx) => (
                    <div
                      key={idx}
                      className={`h-4 w-4 rounded-[3px] ${
                        filled ? "bg-[#1F3A2B]" : "bg-transparent"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="mt-4 text-center">
                <p className="text-xs font-medium text-[#5C7265]">Total Nominal Dinamis</p>
                <p className="tabular-nums mt-0.5 text-3xl font-extrabold text-[#1F3A2B]">
                  {formatRp(payment.amount)}
                </p>
                <p className="mt-1 text-[11px] text-[#5C7265]">
                  Ref: <code className="font-mono">{payment.external_ref}</code>
                </p>
              </div>

              <div className="mt-4 flex w-full items-center gap-2 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2.5 text-xs text-[#1F3A2B]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#477A52]" />
                <span>
                  MDR BI (Okt 2026):{" "}
                  <strong>
                    {payment.mdr_fee === 0
                      ? "Rp0 (Bebas MDR Usaha Mikro ≤ Rp500rb)"
                      : formatRp(payment.mdr_fee)}
                  </strong>
                </span>
              </div>

              {error && (
                <p className="mt-3 text-xs font-semibold text-[#DC2626]">{error}</p>
              )}

              <button
                onClick={handleSimulatePaid}
                disabled={simulating}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#EE6C4D] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#DC5A3B] disabled:opacity-60"
              >
                <QrCode className="h-4 w-4" />
                {simulating
                  ? "Memverifikasi Webhook..."
                  : "Simulasi Scan & Bayar QRIS (Webhook)"}
              </button>
              <p className="mt-2 text-center text-[11px] text-[#5C7265]">
                Status lunas hanya diperbarui melalui verifikasi server penyedia pembayaran.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
