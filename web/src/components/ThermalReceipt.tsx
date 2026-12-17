"use client";

import { useEffect } from "react";
import { CheckCircle2, ChefHat, Printer, X } from "lucide-react";
import { formatRp } from "@/lib/api";
import type { Order } from "@/lib/types";

export interface ThermalReceiptData {
  order: Order;
  cashierName: string;
  paymentMethod: "TUNAI" | "QRIS DINAMIS";
  cashReceived?: number;
  changeAmount?: number;
  autoPrint?: boolean;
}

interface ThermalReceiptModalProps {
  data: ThermalReceiptData;
  onClose: () => void;
}

export function ThermalReceiptModal({
  data,
  onClose,
}: ThermalReceiptModalProps) {
  const { order, cashierName, paymentMethod, cashReceived, changeAmount, autoPrint } =
    data;

  useEffect(() => {
    if (!autoPrint) return;
    const timer = setTimeout(() => {
      window.print();
    }, 350);
    return () => clearTimeout(timer);
  }, [autoPrint]);

  const dateLabel = new Date(order.created_at).toLocaleString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const modeLabel =
    order.order_type === "takeaway"
      ? "Take Away"
      : order.order_type === "booking_preorder"
      ? "Booking"
      : "Dine-In";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/70 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-sm flex-col items-center overflow-y-auto rounded-3xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-5 shadow-2xl">
        {/* Non-print status banner */}
        <div className="flex w-full items-center justify-between pb-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#2F855A]">
            <CheckCircle2 className="h-4 w-4" />
            <span>Lunas &amp; Masuk Dapur (KDS)</span>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-[#5C7265] hover:bg-[#E5F3E7]"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-3 flex w-full items-center gap-2 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3 py-2 text-[11px] font-bold text-[#1F3A2B]">
          <ChefHat className="h-4 w-4 shrink-0 text-[#477A52]" />
          <span>
            Tiket <strong>{order.order_number}</strong> ({order.table_label}) otomatis masuk antrean KDS.
          </span>
        </div>

        {/* 58mm Thermal Receipt Area (Exact Small Receipt Width) */}
        <div
          id="thermal-receipt-print-area"
          className="w-[228px] rounded-lg border border-dashed border-[#94A3B8] bg-white px-3 py-4 font-mono text-[11px] leading-[1.38] text-black shadow-sm"
        >
          <div className="text-center">
            <p className="text-[13px] font-bold tracking-wide">PENDOPO COFFEE</p>
            <p className="text-[10px]">Purwakarta (Sadang)</p>
            <p className="text-[9px]">Jl. Veteran / Sadang No.15</p>
            <p className="text-[9px]">Mulyamekar, Purwakarta</p>
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          <div className="space-y-0.5 text-[10px]">
            <div className="flex justify-between">
              <span>No</span>
              <span className="font-bold">{order.order_number}</span>
            </div>
            <div className="flex justify-between">
              <span>Waktu</span>
              <span>{dateLabel}</span>
            </div>
            <div className="flex justify-between">
              <span>Kasir</span>
              <span>{cashierName}</span>
            </div>
            <div className="flex justify-between">
              <span>Meja</span>
              <span className="font-bold">
                {order.table_label || "Take Away"} ({modeLabel})
              </span>
            </div>
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          {/* Line Items */}
          <div className="space-y-1.5 text-[10px]">
            {order.items.map((it) => (
              <div key={it.id}>
                <p className="font-bold leading-tight">{it.menu_name}</p>
                <div className="flex justify-between">
                  <span className="tabular-nums">
                    {it.quantity} x {formatRp(it.unit_price)}
                  </span>
                  <span className="tabular-nums font-bold">
                    {formatRp(it.unit_price * it.quantity)}
                  </span>
                </div>
                {it.allergy_note && (
                  <p className="text-[9px] italic">* {it.allergy_note}</p>
                )}
              </div>
            ))}
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          {/* Totals */}
          <div className="space-y-0.5 text-[10px]">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatRp(order.subtotal)}</span>
            </div>
            {order.discount_amount > 0 && (
              <div className="flex justify-between">
                <span>Diskon ({order.promo_code})</span>
                <span className="tabular-nums">-{formatRp(order.discount_amount)}</span>
              </div>
            )}
            {order.service_charge > 0 && (
              <div className="flex justify-between">
                <span>Service (5%)</span>
                <span className="tabular-nums">{formatRp(order.service_charge)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>PBJT (10%)</span>
              <span className="tabular-nums">{formatRp(order.pbjt_tax)}</span>
            </div>
          </div>

          <div className="my-2 border-t border-double border-black pt-1.5">
            <div className="flex justify-between text-[12px] font-bold">
              <span>TOTAL</span>
              <span className="tabular-nums">{formatRp(order.grand_total)}</span>
            </div>
            <div className="mt-1 flex justify-between text-[10px]">
              <span>Bayar ({paymentMethod})</span>
              <span className="tabular-nums">
                {formatRp(cashReceived ?? order.grand_total)}
              </span>
            </div>
            {typeof changeAmount === "number" && (
              <div className="flex justify-between text-[10px] font-bold">
                <span>Kembali</span>
                <span className="tabular-nums">{formatRp(changeAmount)}</span>
              </div>
            )}
          </div>

          <div className="my-2 border-t border-dashed border-black pt-2 text-center text-[9px]">
            <p className="font-bold">*** LUNAS • TERKIRIM KE DAPUR ***</p>
            <p className="mt-1">Terima kasih telah berkunjung!</p>
            <p>@pendopo.coffee • #TimelessCoffee</p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-4 grid w-full grid-cols-2 gap-2.5">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#5D9668] bg-white py-2.5 text-xs font-bold text-[#1F3A2B] hover:bg-[#E5F3E7]"
          >
            <Printer className="h-4 w-4 text-[#5D9668]" />
            Cetak Struk 58mm
          </button>
          <button
            onClick={onClose}
            className="rounded-xl bg-[#EE6C4D] py-2.5 text-xs font-extrabold text-white hover:bg-[#DC5A3B]"
          >
            Transaksi Baru
          </button>
        </div>
      </div>
    </div>
  );
}
