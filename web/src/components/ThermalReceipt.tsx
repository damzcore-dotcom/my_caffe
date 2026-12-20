"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ChefHat, Eye, Printer, X } from "lucide-react";
import { apiFetch, authFetch, DEFAULT_CAFE_SLUG, formatRp } from "@/lib/api";
import type { Order, PrintReceiptResponse, ReceiptConfig } from "@/lib/types";

export const DEFAULT_RECEIPT_CONFIG: ReceiptConfig = {
  tenant_id: "",
  paper_width_mm: 58,
  show_logo: false,
  logo_url: "",
  store_name: "PENDOPO COFFEE",
  branch_subtitle: "Purwakarta (Sadang)",
  address_line1: "Jl. Veteran / Sadang No.15",
  address_line2: "Mulyamekar, Purwakarta 41151",
  phone: "Telp: 0264-8304821",
  show_cashier_name: true,
  show_table_info: true,
  show_item_notes: true,
  show_tax_breakdown: true,
  show_kitchen_status: true,
  show_wifi_info: true,
  wifi_name: "PendopoCoffee_Free",
  wifi_password: "kopipendopo",
  footer_line1: "Terima kasih telah berkunjung!",
  footer_line2: "@pendopo.coffee • #TimelessCoffee",
  silent_print_enabled: true,
  printer_name: "",
};

export interface ThermalReceiptData {
  order: Order;
  cashierName: string;
  paymentMethod: "TUNAI" | "QRIS DINAMIS";
  cashReceived?: number;
  changeAmount?: number;
  autoPrint?: boolean;
}

export async function printThermalReceiptDirect(
  data: ThermalReceiptData,
  options?: {
    printerNameOverride?: string;
    receiptConfigOverride?: ReceiptConfig;
  }
): Promise<PrintReceiptResponse> {
  return authFetch<PrintReceiptResponse>("/pos/print-receipt", {
    method: "POST",
    body: JSON.stringify({
      order: data.order,
      cashier_name: data.cashierName,
      payment_method: data.paymentMethod,
      cash_received: data.cashReceived ?? data.order.grand_total,
      change_amount: typeof data.changeAmount === "number" ? data.changeAmount : null,
      printer_name_override: options?.printerNameOverride || null,
      receipt_config_override: options?.receiptConfigOverride || null,
    }),
  });
}

export function ThermalReceiptPaper({
  data,
  config,
  printable = true,
}: {
  data: ThermalReceiptData;
  config: ReceiptConfig;
  printable?: boolean;
}) {
  const { order, cashierName, paymentMethod, cashReceived, changeAmount } = data;
  const is80 = config.paper_width_mm === 80;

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
    <div
      id={printable ? "thermal-receipt-print-area" : undefined}
      data-receipt-paper="true"
      style={
        {
          "--receipt-width": is80 ? "80mm" : "58mm",
        } as React.CSSProperties
      }
      className={`${
        is80 ? "w-[302px] text-[12px]" : "w-[228px] text-[11px]"
      } max-w-full rounded-lg border border-dashed border-[#94A3B8] bg-white px-3 py-4 font-mono leading-[1.38] text-black shadow-sm`}
    >
      {/* Header */}
      <div className="text-center">
        {config.show_logo && config.logo_url && (
          <img
            src={config.logo_url}
            alt={config.store_name}
            className="mx-auto mb-1.5 h-12 w-12 rounded-xl bg-white object-contain p-0.5 grayscale"
          />
        )}
        <p className={`${is80 ? "text-[15px]" : "text-[13px]"} font-bold tracking-wide`}>
          {config.store_name}
        </p>
        {config.branch_subtitle && (
          <p className="text-[10px] font-semibold">{config.branch_subtitle}</p>
        )}
        {config.address_line1 && <p className="text-[9px]">{config.address_line1}</p>}
        {config.address_line2 && <p className="text-[9px]">{config.address_line2}</p>}
        {config.phone && <p className="text-[9px]">{config.phone}</p>}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      {/* Meta */}
      <div className="space-y-0.5 text-[10px]">
        <div className="flex justify-between">
          <span>No</span>
          <span className="font-bold">{order.order_number}</span>
        </div>
        <div className="flex justify-between">
          <span>Waktu</span>
          <span>{dateLabel}</span>
        </div>
        {config.show_cashier_name && (
          <div className="flex justify-between">
            <span>Kasir</span>
            <span>{cashierName}</span>
          </div>
        )}
        {config.show_table_info && (
          <div className="flex justify-between gap-2">
            <span>Meja</span>
            <span className="truncate font-bold">
              {order.table_label || "Take Away"} ({modeLabel})
            </span>
          </div>
        )}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      {/* Items */}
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
            {config.show_item_notes && it.allergy_note && (
              <p className="text-[9px] italic">* {it.allergy_note}</p>
            )}
          </div>
        ))}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      {/* Tax & Subtotal */}
      {config.show_tax_breakdown && (
        <div className="space-y-0.5 text-[10px]">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatRp(order.subtotal)}</span>
          </div>
          {order.discount_amount > 0 && (
            <div className="flex justify-between">
              <span>
                {order.promo_code?.trim()
                  ? `Diskon (${order.promo_code})`
                  : "Potongan / DP"}
              </span>
              <span className="tabular-nums">-{formatRp(order.discount_amount)}</span>
            </div>
          )}
          {order.service_charge > 0 && (
            <div className="flex justify-between">
              <span>Service Charge</span>
              <span className="tabular-nums">{formatRp(order.service_charge)}</span>
            </div>
          )}
          {order.pbjt_tax > 0 && (
            <div className="flex justify-between">
              <span>PBJT Restoran</span>
              <span className="tabular-nums">{formatRp(order.pbjt_tax)}</span>
            </div>
          )}
        </div>
      )}

      {/* Grand Total & Payment */}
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

      {/* Wi-Fi Info */}
      {config.show_wifi_info && config.wifi_name && (
        <div className="my-2 border-t border-dashed border-black pt-1.5 text-center text-[9px]">
          <p className="font-bold">FREE WI-FI</p>
          <p>
            SSID: {config.wifi_name} • Pass: {config.wifi_password}
          </p>
        </div>
      )}

      {/* Footer */}
      <div className="my-2 border-t border-dashed border-black pt-2 text-center text-[9px]">
        {config.show_kitchen_status && (
          <p className="font-bold">*** LUNAS • TERKIRIM KE DAPUR ***</p>
        )}
        {config.footer_line1 && <p className="mt-1">{config.footer_line1}</p>}
        {config.footer_line2 && <p>{config.footer_line2}</p>}
      </div>
    </div>
  );
}

interface ThermalReceiptModalProps {
  data: ThermalReceiptData;
  onClose: () => void;
}

export function ThermalReceiptModal({
  data,
  onClose,
}: ThermalReceiptModalProps) {
  const [config, setConfig] = useState<ReceiptConfig>(DEFAULT_RECEIPT_CONFIG);
  const [loaded, setLoaded] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printStatus, setPrintStatus] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<ReceiptConfig>(`/public/${DEFAULT_CAFE_SLUG}/receipt-config`)
      .then((res) => setConfig(res))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  async function handleDirectPrint() {
    setPrinting(true);
    setPrintStatus(null);
    try {
      const res = await printThermalReceiptDirect(data);
      setPrintStatus(`✅ ${res.message}`);
    } catch (e) {
      setPrintStatus(
        `⚠️ ${e instanceof Error ? e.message : "Gagal cetak langsung — gunakan Preview Browser."}`
      );
    } finally {
      setPrinting(false);
    }
  }

  useEffect(() => {
    if (!loaded || !data.autoPrint) return;
    if (config.silent_print_enabled === false) {
      const timer = setTimeout(() => {
        window.print();
      }, 250);
      return () => clearTimeout(timer);
    }
    // Silent direct print (no browser dialog!)
    handleDirectPrint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, data.autoPrint]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/70 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-sm flex-col items-center overflow-y-auto rounded-3xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-5 shadow-2xl">
        <div className="flex w-full items-center justify-between pb-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#2F855A]">
            <CheckCircle2 className="h-4 w-4" />
            <span>Struk Thermal ({config.paper_width_mm}mm)</span>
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
            Tiket <strong>{data.order.order_number}</strong> ({data.order.table_label}) tercatat &amp; terkirim ke KDS.
          </span>
        </div>

        {printStatus && (
          <div className="mb-3 w-full rounded-xl border border-[#F5DF98] bg-[#FEF5D4] px-3 py-2 text-[11px] font-bold text-[#1F3A2B]">
            {printStatus}
          </div>
        )}

        <ThermalReceiptPaper data={data} config={config} printable />

        <div className="mt-4 grid w-full grid-cols-2 gap-2">
          <button
            disabled={printing}
            onClick={handleDirectPrint}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#5D9668] py-2.5 text-xs font-extrabold text-white hover:bg-[#477A52] disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            {printing ? "Mencetak..." : "Cetak Langsung"}
          </button>
          <button
            onClick={onClose}
            className="rounded-xl bg-[#EE6C4D] py-2.5 text-xs font-extrabold text-white hover:bg-[#DC5A3B]"
          >
            Transaksi Baru
          </button>
        </div>
        <button
          onClick={() => window.print()}
          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#DCE7DD] bg-white py-2 text-[11px] font-bold text-[#5C7265] hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
        >
          <Eye className="h-3.5 w-3.5" />
          Buka Dialog Preview Browser (Opsional)
        </button>
      </div>
    </div>
  );
}
