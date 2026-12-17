"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ChefHat,
  Coffee,
  LayoutDashboard,
  LogOut,
  MapPin,
  Minus,
  Plus,
  Printer,
  QrCode,
  Search,
  Send,
  Split,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  apiFetch,
  BRANCH_KEMANG_ID,
  DEFAULT_CAFE_SLUG,
  formatRp,
  WS_BASE,
} from "@/lib/api";
import type {
  CafeTable,
  Order,
  Payment,
  PublicMenuItem,
  Shift,
} from "@/lib/types";
import { QrisModal } from "@/components/QrisModal";
import { StaffGuard } from "@/components/StaffGuard";
import {
  ThermalReceiptModal,
  type ThermalReceiptData,
} from "@/components/ThermalReceipt";

interface PosCartItem {
  menu: PublicMenuItem;
  quantity: number;
  note: string;
}

export default function CashierPosPage() {
  return (
    <StaffGuard
      allowedRoles={["cashier", "branch_manager", "owner"]}
      areaName="Kasir / POS"
    >
      {(session, logout) => (
        <CashierPosContent
          staffName={session.user.full_name}
          canOpenDashboard={
            session.user.role === "owner" ||
            session.user.role === "branch_manager" ||
            session.user.role === "super_admin"
          }
          onLogout={logout}
        />
      )}
    </StaffGuard>
  );
}

function CashierPosContent({
  staffName,
  canOpenDashboard,
  onLogout,
}: {
  staffName: string;
  canOpenDashboard: boolean;
  onLogout: () => void;
}) {
  const [menuItems, setMenuItems] = useState<PublicMenuItem[]>([]);
  const [categories, setCategories] = useState<string[]>(["Semua"]);
  const [selectedCategory, setSelectedCategory] = useState("Semua");
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [shift, setShift] = useState<Shift | null>(null);
  const [mode, setMode] = useState<"dine_in" | "takeaway" | "booking_preorder">("dine_in");

  // MANDATORY TABLE-FIRST SELECTION (empty by default so cashier never puts order on wrong table!)
  const [selectedTableId, setSelectedTableId] = useState<string>("");
  const [tablePickerOpen, setTablePickerOpen] = useState<boolean>(true);
  const [takeawayCustomer, setTakeawayCustomer] = useState<string>("");

  const [search, setSearch] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Payment Confirmation Modal
  const [confirmPayMode, setConfirmPayMode] = useState<"cash" | "qris" | null>(null);
  const [cashTendered, setCashTendered] = useState<number>(0);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState<boolean>(true);

  // Dynamic QRIS & Thermal 58mm Receipt states
  const [activeQris, setActiveQris] = useState<{
    payment: Payment;
    order: Order;
  } | null>(null);
  const [receiptData, setReceiptData] = useState<ThermalReceiptData | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ThermalReceiptData | null>(null);

  const [closeShiftModal, setCloseShiftModal] = useState(false);
  const [actualCashInput, setActualCashInput] = useState("2845000");

  const loadPosData = useCallback(async () => {
    try {
      const [menuRes, tablesRes, shiftRes] = await Promise.all([
        apiFetch<{ categories: string[]; items: PublicMenuItem[] }>(
          `/public/${DEFAULT_CAFE_SLUG}/purwakarta/menu`
        ),
        apiFetch<CafeTable[]>(`/branches/${BRANCH_KEMANG_ID}/tables`),
        apiFetch<Shift | null>(`/branches/${BRANCH_KEMANG_ID}/shifts/current`),
      ]);
      setCategories(["Semua", ...menuRes.categories]);
      setMenuItems(menuRes.items);
      setTables(tablesRes);
      setShift(shiftRes);
      if (shiftRes) setActualCashInput(String(shiftRes.expected_cash));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadPosData();
    const ws = new WebSocket(`${WS_BASE}/ws/branches/${BRANCH_KEMANG_ID}`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.event === "waiter_called") {
          setToast(`🔔 Panggilan Meja: ${msg.data.table_label} — ${msg.data.message}`);
        }
        loadPosData();
      } catch {
        // ignore
      }
    };
    return () => ws.close();
  }, [loadPosData]);

  const selectedTable = tables.find((t) => t.id === selectedTableId) || null;
  const needsTable = mode !== "takeaway";

  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      const catOk = selectedCategory === "Semua" || item.category === selectedCategory;
      const q = search.trim().toLowerCase();
      return catOk && (!q || item.name.toLowerCase().includes(q));
    });
  }, [menuItems, selectedCategory, search]);

  function addOrStep(menu: PublicMenuItem, delta: number) {
    if (!menu.is_available && delta > 0) return;
    // Guard: force cashier to pick a table BEFORE adding items in Dine-In / Booking mode
    if (delta > 0 && needsTable && !selectedTable) {
      setTablePickerOpen(true);
      setToast("⚠️ Pilih meja terlebih dahulu sebelum memilih menu!");
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menu.id === menu.id);
      if (idx === -1 && delta > 0) return [...prev, { menu, quantity: 1, note: "" }];
      if (idx === -1) return prev;
      const nextQty = prev[idx].quantity + delta;
      if (nextQty <= 0) return prev.filter((c) => c.menu.id !== menu.id);
      const copy = [...prev];
      copy[idx] = { ...copy[idx], quantity: nextQty };
      return copy;
    });
  }

  function updatePosItemNote(menuId: string, note: string) {
    setCart((prev) =>
      prev.map((c) => (c.menu.id === menuId ? { ...c, note } : c))
    );
  }

  const subtotal = cart.reduce((s, c) => s + c.menu.price * c.quantity, 0);
  const estDiscount =
    promoCode.trim().toUpperCase() === "BOTANI15" && subtotal >= 50000
      ? Math.floor(subtotal * 0.15)
      : promoCode.trim().toUpperCase() === "PENDOPO20K" && subtotal >= 100000
      ? 20000
      : 0;
  const net = Math.max(0, subtotal - estDiscount);
  const serviceCharge = mode === "takeaway" ? 0 : Math.floor(net * 0.05);
  const pbjtTax = Math.floor((net + serviceCharge) * 0.1);
  const grandTotal = net + serviceCharge + pbjtTax;

  function openPaymentConfirmation(payMode: "cash" | "qris") {
    if (cart.length === 0) return;
    if (needsTable && !selectedTable) {
      setTablePickerOpen(true);
      setToast("⚠️ Meja belum dipilih! Pilih meja terlebih dahulu sebelum bayar.");
      return;
    }
    setCashTendered(grandTotal);
    setConfirmPayMode(payMode);
  }

  async function finalizeOrder(action: "kitchen_only" | "cash" | "qris") {
    if (cart.length === 0) return;
    if (needsTable && !selectedTable) {
      setTablePickerOpen(true);
      setToast("⚠️ Pilih meja terlebih dahulu.");
      return;
    }
    if (action === "cash" && cashTendered < grandTotal) {
      setToast(`❌ Uang tunai kurang! Total tagihan ${formatRp(grandTotal)}.`);
      return;
    }

    setBusy(true);
    try {
      const resolvedLabel =
        mode === "takeaway"
          ? takeawayCustomer.trim()
            ? `Take Away (${takeawayCustomer.trim()})`
            : "Take Away Counter"
          : selectedTable!.label;

      // 1. Create order -> Backend automatically broadcasts to KDS Dapur!
      const order = await apiFetch<Order>("/orders", {
        method: "POST",
        body: JSON.stringify({
          branch_id: BRANCH_KEMANG_ID,
          order_type: mode,
          table_label: resolvedLabel,
          promo_code: promoCode.trim() || null,
          from_pos: true,
          items: cart.map((c) => ({
            menu_id: c.menu.id,
            quantity: c.quantity,
            allergy_note: c.note.trim() || null,
          })),
        }),
      });

      const cashierLabel = staffName || shift?.cashier_name || "Kasir";

      if (action === "cash") {
        // 2. Record cash payment -> open 58mm thermal receipt & auto-print
        const cashRes = await apiFetch<{
          cash_received: number;
          change_amount: number;
        }>("/payments/cash", {
          method: "POST",
          body: JSON.stringify({
            order_id: order.id,
            cash_received: Math.max(cashTendered, order.grand_total),
          }),
        });

        const nextReceipt: ThermalReceiptData = {
          order: { ...order, payment_status: "paid" },
          cashierName: cashierLabel,
          paymentMethod: "TUNAI",
          cashReceived: cashRes.cash_received,
          changeAmount: cashRes.change_amount,
          autoPrint: autoPrintReceipt,
        };
        setReceiptData(nextReceipt);
        setLastReceipt({ ...nextReceipt, autoPrint: false });
        setConfirmPayMode(null);
        setToast(
          `✅ ${order.order_number} (${resolvedLabel}) LUNAS Tunai, struk 58mm dicetak & masuk KDS!`
        );
      } else if (action === "qris") {
        const payment = await apiFetch<Payment>("/payments/qris", {
          method: "POST",
          body: JSON.stringify({ order_id: order.id, provider: "midtrans" }),
        });
        setConfirmPayMode(null);
        setActiveQris({ payment, order });
      } else {
        setToast(
          `🍳 ${order.order_number} (${resolvedLabel}) dikirim langsung ke Layar Dapur (KDS)!`
        );
      }

      // Reset cart & table selection so next customer requires fresh table selection
      setCart([]);
      setPromoCode("");
      setTakeawayCustomer("");
      if (needsTable) {
        setSelectedTableId("");
      }
      await loadPosData();
    } catch (e) {
      setToast(`❌ ${e instanceof Error ? e.message : "Gagal memproses order"}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseShift() {
    try {
      const res = await apiFetch<{ cash_variance: number }>(
        `/branches/${BRANCH_KEMANG_ID}/shifts/close`,
        {
          method: "POST",
          body: JSON.stringify({ actual_cash: Number(actualCashInput) || 0 }),
        }
      );
      setCloseShiftModal(false);
      setToast(`Shift ditutup. Selisih kas: ${formatRp(res.cash_variance)}.`);
      await loadPosData();
    } catch (e) {
      setToast(`❌ ${e instanceof Error ? e.message : "Gagal menutup shift"}`);
    }
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#FDFCF6] pb-20 text-[#1F3A2B] lg:pb-0">
      {/* Vibrant Matcha Header */}
      <header className="bg-[#5D9668] px-4 py-3 text-white shadow-sm">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#477A52] shadow-xs">
              <Coffee className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-base font-extrabold leading-tight">
                POS Kasir — Pendopo Coffee Purwakarta
              </p>
              <div className="flex items-center gap-2 text-[11px] text-[#E5F3E7]">
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="h-3 w-3" />
                  Kasir: <strong className="text-white">{staffName || shift?.cashier_name}</strong>
                </span>
                <span>•</span>
                <span className="tabular-nums">
                  Kas Laci:{" "}
                  <strong className="rounded bg-[#FEF5D4] px-1.5 py-0.5 text-[#1F3A2B]">
                    {formatRp(shift?.expected_cash || 2845000)}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-[#477A52] p-1 text-xs font-bold">
            {[
              { id: "dine_in", label: "Dine-In" },
              { id: "takeaway", label: "Takeaway" },
              { id: "booking_preorder", label: "Booking" },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  const nextMode = m.id as "dine_in" | "takeaway" | "booking_preorder";
                  setMode(nextMode);
                  if (nextMode !== "takeaway" && !selectedTableId) {
                    setTablePickerOpen(true);
                  } else if (nextMode === "takeaway") {
                    setTablePickerOpen(false);
                  }
                }}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  mode === m.id
                    ? "bg-[#EE6C4D] text-white shadow-2xs"
                    : "text-[#E5F3E7] hover:text-white"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {canOpenDashboard && (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/20 px-3 py-2 text-xs font-bold text-white hover:bg-white/30"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Dashboard
              </Link>
            )}
            <button
              onClick={() => setCloseShiftModal(true)}
              className="rounded-xl bg-[#FEF5D4] px-3.5 py-2 text-xs font-bold text-[#92400E] hover:brightness-95"
            >
              Tutup Shift
            </button>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FCE4E4] px-3.5 py-2 text-xs font-bold text-[#DC2626] hover:brightness-95"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div className="border-b border-[#F5DF98] bg-[#FEF5D4] px-4 py-2 text-center text-xs font-bold text-[#1F3A2B]">
          {toast}
          <button onClick={() => setToast(null)} className="ml-4 underline">
            Tutup
          </button>
        </div>
      )}

      {/* Mandatory Table Banner if Dine-In/Booking and table not chosen yet */}
      {needsTable && !selectedTable && (
        <div className="border-b-2 border-[#EE6C4D] bg-[#FCE4E4] px-4 py-2.5 text-center text-xs font-extrabold text-[#DC2626]">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" />
            Langkah 1 Wajib: Pilih meja tamu terlebih dahulu agar pesanan tidak salah meja!
          </span>
          <button
            onClick={() => setTablePickerOpen(true)}
            className="ml-3 rounded-lg bg-[#EE6C4D] px-3 py-1 text-white"
          >
            Pilih Meja Sekarang
          </button>
        </div>
      )}

      {/* Split Workspace */}
      <div className="mx-auto grid w-full max-w-[1600px] flex-1 gap-4 p-4 lg:grid-cols-12">
        <section className="flex flex-col lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D9668]" />
              <input
                type="text"
                placeholder="Cari menu cepat..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-[#DCE7DD] bg-white py-2.5 pl-10 pr-3 text-sm focus:border-[#5D9668] focus:outline-none"
              />
            </div>

            <div className="flex gap-1.5 overflow-x-auto">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 rounded-full border px-4 py-2 text-xs font-bold transition ${
                    selectedCategory === cat
                      ? "border-[#5D9668] bg-[#5D9668] text-white"
                      : "border-[#B8DABF] bg-[#E5F3E7]/60 text-[#1F3A2B] hover:bg-[#E5F3E7]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredItems.map((item) => {
              const inCart = cart.find((c) => c.menu.id === item.id)?.quantity || 0;
              return (
                <div
                  key={item.id}
                  onClick={() => addOrStep(item, 1)}
                  className={`cursor-pointer rounded-2xl border-2 bg-white p-3 transition hover:shadow-md ${
                    inCart > 0
                      ? "border-[#EE6C4D] bg-[#FEF5D4]/35"
                      : "border-[#DCE7DD] hover:border-[#5D9668]"
                  } ${!item.is_available ? "opacity-50" : ""}`}
                >
                  <div className="flex gap-3">
                    <img
                      src={item.image_url}
                      alt={item.name}
                      className="h-16 w-16 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-extrabold">{item.name}</p>
                      <p className="tabular-nums mt-0.5 text-sm font-extrabold text-[#EE6C4D]">
                        {formatRp(item.price)}
                      </p>
                      <div className="mt-1 flex items-center justify-between text-[11px]">
                        <span
                          className={`font-bold ${
                            (item.stock_portion ?? 20) <= 10
                              ? "text-[#D97706]"
                              : "text-[#2F855A]"
                          }`}
                        >
                          {item.is_available
                            ? `Sisa ${item.stock_portion ?? "∞"} porsi`
                            : "Habis"}
                        </span>
                        {inCart > 0 && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#5D9668] px-1.5 py-0.5 text-white"
                          >
                            <button onClick={() => addOrStep(item, -1)}>
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="tabular-nums px-1 text-xs font-extrabold">
                              {inCart}
                            </span>
                            <button onClick={() => addOrStep(item, 1)}>
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right Panel: Active Order Summary */}
        <aside
          id="pos-cart-panel"
          className="flex flex-col rounded-2xl border-2 border-[#B8DABF] bg-white p-4 shadow-sm lg:col-span-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#DCE7DD] pb-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#5D9668]">
                {mode === "takeaway" ? "Pesanan Take Away" : "Meja Terpilih"}
              </p>
              <h2 className="font-display text-lg font-extrabold">
                {mode === "takeaway" ? (
                  "Take Away Counter"
                ) : selectedTable ? (
                  <span className="text-[#1F3A2B]">{selectedTable.label}</span>
                ) : (
                  <span className="text-[#DC2626]">Belum Pilih Meja!</span>
                )}
              </h2>
            </div>

            {needsTable ? (
              <button
                onClick={() => setTablePickerOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  selectedTable
                    ? "border border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B] hover:bg-[#5D9668] hover:text-white"
                    : "bg-[#EE6C4D] text-white animate-pulse"
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                {selectedTable ? "Ganti Meja" : "Pilih Meja"}
              </button>
            ) : (
              <input
                type="text"
                placeholder="Nama tamu (opsional)"
                value={takeawayCustomer}
                onChange={(e) => setTakeawayCustomer(e.target.value)}
                className="w-40 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-1.5 text-xs font-bold"
              />
            )}
          </div>

          <div className="mt-3 min-h-[200px] flex-1 space-y-2 overflow-y-auto">
            {cart.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-10 text-center text-xs text-[#5C7265]">
                <Coffee className="h-8 w-8 text-[#B8DABF]" />
                <p className="mt-2 font-bold">
                  {needsTable && !selectedTable
                    ? "Pilih meja terlebih dahulu, lalu ketuk menu"
                    : "Ketuk kartu menu di kiri untuk menambah order"}
                </p>
              </div>
            ) : (
              cart.map((line) => (
                <div
                  key={line.menu.id}
                  className="rounded-xl bg-[#E5F3E7]/50 px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-extrabold">{line.menu.name}</p>
                      <p className="tabular-nums text-[11px] text-[#5C7265]">
                        {formatRp(line.menu.price)} × {line.quantity}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums font-extrabold">
                        {formatRp(line.menu.price * line.quantity)}
                      </span>
                      <button
                        onClick={() => addOrStep(line.menu, -line.quantity)}
                        className="text-[#DC2626]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    placeholder="Catatan item (es pisah, pedas, alergi...)"
                    value={line.note}
                    onChange={(e) => updatePosItemNote(line.menu.id, e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-white px-2.5 py-1 text-[11px] focus:border-[#5D9668] focus:outline-none"
                  />
                </div>
              ))
            )}
          </div>

          <div className="mt-3 border-t border-[#DCE7DD] pt-3">
            <input
              type="text"
              placeholder="Kode promo (BOTANI15 / PENDOPO20K)"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-bold uppercase"
            />
          </div>

          <div className="mt-3 space-y-1.5 border-t border-[#DCE7DD] pt-3 text-xs">
            <div className="flex justify-between text-[#5C7265]">
              <span>Subtotal</span>
              <span className="tabular-nums font-bold text-[#1F3A2B]">{formatRp(subtotal)}</span>
            </div>
            {estDiscount > 0 && (
              <div className="flex justify-between font-bold text-[#2F855A]">
                <span>Diskon ({promoCode.toUpperCase()})</span>
                <span className="tabular-nums">-{formatRp(estDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#5C7265]">
              <span>Service Charge ({mode === "takeaway" ? "0%" : "5%"})</span>
              <span className="tabular-nums font-bold text-[#1F3A2B]">{formatRp(serviceCharge)}</span>
            </div>
            <div className="flex justify-between text-[#5C7265]">
              <span>PBJT Restoran (10%)</span>
              <span className="tabular-nums font-bold text-[#1F3A2B]">{formatRp(pbjtTax)}</span>
            </div>
            <div className="flex justify-between border-t border-[#DCE7DD] pt-2 text-base font-extrabold">
              <span>Total Tagihan</span>
              <span className="tabular-nums text-lg text-[#EE6C4D]">{formatRp(grandTotal)}</span>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={busy || cart.length === 0}
                onClick={() => openPaymentConfirmation("qris")}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EE6C4D] px-3 py-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#DC5A3B] disabled:opacity-40"
              >
                <QrCode className="h-4 w-4" />
                Bayar QRIS
              </button>
              <button
                disabled={busy || cart.length === 0}
                onClick={() => openPaymentConfirmation("cash")}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#5D9668] px-3 py-3 text-xs font-extrabold text-white transition hover:bg-[#477A52] disabled:opacity-40"
              >
                <Banknote className="h-4 w-4" />
                Bayar Tunai
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px] font-bold">
              <button
                disabled={busy || cart.length === 0}
                onClick={() => finalizeOrder("kitchen_only")}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#B8DABF] bg-[#E5F3E7]/60 py-2 text-[#1F3A2B] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                Kirim Dapur
              </button>
              <button
                onClick={() => setToast("Mode Split Bill siap: pisah item ke transaksi berikutnya.")}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#F5DF98] bg-[#FEF5D4]/70 py-2 text-[#92400E]"
              >
                <Split className="h-3.5 w-3.5" />
                Split Bill
              </button>
              <button
                disabled={!lastReceipt}
                onClick={() => lastReceipt && setReceiptData({ ...lastReceipt, autoPrint: true })}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] py-2 text-[#1F3A2B] disabled:opacity-40"
              >
                <Printer className="h-3.5 w-3.5" />
                Struk Akhir
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* MODAL 1: MANDATORY TABLE-FIRST PICKER */}
      {tablePickerOpen && needsTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-3xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#DCE7DD] pb-4">
              <div>
                <span className="inline-block rounded-full bg-[#FEF5D4] px-3 py-0.5 text-[11px] font-extrabold text-[#92400E]">
                  Langkah 1 Wajib • Pencegahan Salah Meja
                </span>
                <h2 className="font-display mt-1 text-2xl font-extrabold text-[#1F3A2B]">
                  Pilih Meja Tamu Terlebih Dahulu
                </h2>
                <p className="text-xs text-[#5C7265]">
                  Ketuk meja tempat tamu duduk atau pindah ke mode Take Away jika dibawa pulang.
                </p>
              </div>
              {selectedTable && (
                <button
                  onClick={() => setTablePickerOpen(false)}
                  className="rounded-lg p-1.5 text-[#5C7265] hover:bg-[#E5F3E7]"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="mt-4 grid max-h-[52vh] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3">
              {tables.map((t) => {
                const isSelected = selectedTableId === t.id;
                const statusBadge =
                  t.status === "available"
                    ? { label: "Kosong", cls: "bg-[#E5F3E7] border-[#5D9668] text-[#2F855A]" }
                    : t.status === "occupied"
                    ? { label: "Terisi (Tambah Order)", cls: "bg-[#FCE4E4] border-[#EE6C4D] text-[#DC2626]" }
                    : { label: "Reservasi", cls: "bg-[#FEF5D4] border-[#F59E0B] text-[#B45309]" };

                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      setSelectedTableId(t.id);
                      setTablePickerOpen(false);
                      setToast(`Meja aktif dipilih: ${t.label} (${t.floor})`);
                    }}
                    className={`rounded-2xl border-2 p-4 text-left transition hover:scale-[1.01] ${statusBadge.cls} ${
                      isSelected ? "ring-4 ring-[#EE6C4D]/40" : ""
                    }`}
                  >
                    <p className="font-display text-base font-extrabold text-[#1F3A2B]">
                      {t.label}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5C7265]">{t.floor}</p>
                    <div className="mt-2 flex items-center justify-between text-[11px] font-bold">
                      <span className="inline-flex items-center gap-1 text-[#5C7265]">
                        <Users className="h-3 w-3" />
                        {t.capacity} org
                      </span>
                      <span>{statusBadge.label}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE7DD] pt-4">
              <button
                onClick={() => {
                  setMode("takeaway");
                  setTablePickerOpen(false);
                }}
                className="rounded-xl border-2 border-[#EE6C4D] bg-white px-4 py-2 text-xs font-extrabold text-[#EE6C4D] hover:bg-[#FCE4E4]/40"
              >
                Atau Lanjut Mode Take Away (Tanpa Meja)
              </button>
              {selectedTable && (
                <button
                  onClick={() => setTablePickerOpen(false)}
                  className="rounded-xl bg-[#5D9668] px-5 py-2 text-xs font-extrabold text-white"
                >
                  Lanjut dengan {selectedTable.label}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: PAYMENT CONFIRMATION (VERIFY TABLE + AUTO-PRINT 58MM + AUTO-KDS) */}
      {confirmPayMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/70 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between border-b border-[#DCE7DD] pb-3">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#5D9668]">
                  Konfirmasi Pembayaran ({confirmPayMode === "cash" ? "Tunai" : "QRIS Dinamis"})
                </p>
                <h3 className="font-display text-xl font-extrabold text-[#1F3A2B]">
                  Cek Meja &amp; Pesanan Sebelum Bayar
                </h3>
              </div>
              <button
                onClick={() => setConfirmPayMode(null)}
                className="rounded-lg p-1 text-[#5C7265] hover:bg-[#E5F3E7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Big Unmistakable Table Verification Callout */}
            <div className="mt-4 flex items-center justify-between rounded-2xl border-2 border-[#F5DF98] bg-[#FEF5D4] px-4 py-3">
              <div>
                <p className="text-[10px] font-extrabold uppercase text-[#92400E]">
                  Pastikan Meja Benar
                </p>
                <p className="font-display text-lg font-extrabold text-[#1F3A2B]">
                  {mode === "takeaway"
                    ? takeawayCustomer.trim()
                      ? `Take Away (${takeawayCustomer.trim()})`
                      : "Take Away Counter"
                    : selectedTable?.label}
                </p>
              </div>
              {needsTable && (
                <button
                  onClick={() => {
                    setConfirmPayMode(null);
                    setTablePickerOpen(true);
                  }}
                  className="rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold text-[#92400E] shadow-2xs"
                >
                  Ubah Meja
                </button>
              )}
            </div>

            {/* Item Summary */}
            <div className="mt-3 max-h-36 space-y-1.5 overflow-y-auto rounded-xl border border-[#DCE7DD] bg-white p-3 text-xs">
              {cart.map((c) => (
                <div key={c.menu.id} className="flex justify-between gap-2">
                  <div>
                    <span className="font-bold">
                      {c.quantity}× {c.menu.name}
                    </span>
                    {c.note.trim() && (
                      <span className="block text-[10px] font-semibold text-[#B45309]">
                        * {c.note}
                      </span>
                    )}
                  </div>
                  <span className="tabular-nums shrink-0 font-extrabold">
                    {formatRp(c.menu.price * c.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between rounded-xl bg-[#E5F3E7] px-4 py-3">
              <span className="text-xs font-extrabold text-[#1F3A2B]">Total Tagihan</span>
              <span className="tabular-nums text-2xl font-extrabold text-[#EE6C4D]">
                {formatRp(grandTotal)}
              </span>
            </div>

            {/* Cash Denominations & Change Calculator */}
            {confirmPayMode === "cash" && (
              <div className="mt-4 space-y-2.5 text-xs">
                <label className="block font-bold">
                  Uang Tunai Diterima (Rp)
                  <input
                    type="number"
                    min={grandTotal}
                    value={cashTendered}
                    onChange={(e) => setCashTendered(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3.5 py-2.5 text-lg font-extrabold"
                  />
                </label>

                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: "Uang Pas", val: grandTotal },
                    { label: "Rp50rb", val: 50000 },
                    { label: "Rp100rb", val: 100000 },
                    { label: "Rp200rb", val: 200000 },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => setCashTendered(btn.val)}
                      className="rounded-lg border border-[#B8DABF] bg-white py-1.5 text-[11px] font-bold hover:bg-[#E5F3E7]"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between rounded-xl bg-white px-3.5 py-2 border border-[#DCE7DD]">
                  <span className="font-bold text-[#5C7265]">Kembalian</span>
                  <span
                    className={`tabular-nums text-base font-extrabold ${
                      cashTendered >= grandTotal ? "text-[#2F855A]" : "text-[#DC2626]"
                    }`}
                  >
                    {cashTendered >= grandTotal
                      ? formatRp(cashTendered - grandTotal)
                      : "Kurang!"}
                  </span>
                </div>
              </div>
            )}

            {/* Auto-print & Auto-KDS confirmation checkbox */}
            <label className="mt-4 flex items-center gap-2 rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5 text-xs font-bold text-[#1F3A2B]">
              <input
                type="checkbox"
                checked={autoPrintReceipt}
                onChange={(e) => setAutoPrintReceipt(e.target.checked)}
                className="h-4 w-4 accent-[#5D9668]"
              />
              <span className="inline-flex items-center gap-1.5">
                <Printer className="h-3.5 w-3.5 text-[#5D9668]" />
                Otomatis cetak struk kecil 58mm &amp; kirim ke Dapur (KDS)
              </span>
            </label>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmPayMode(null)}
                className="rounded-xl border border-[#DCE7DD] bg-white py-3 text-xs font-bold"
              >
                Batal
              </button>
              <button
                disabled={
                  busy || (confirmPayMode === "cash" && cashTendered < grandTotal)
                }
                onClick={() => finalizeOrder(confirmPayMode)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EE6C4D] py-3 text-xs font-extrabold text-white shadow-sm hover:bg-[#DC5A3B] disabled:opacity-50"
              >
                <ChefHat className="h-4 w-4" />
                {busy
                  ? "Memproses..."
                  : confirmPayMode === "cash"
                  ? "Bayar, Cetak & Masuk Dapur"
                  : "Buat QRIS & Masuk Dapur"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: CLOSE SHIFT */}
      {closeShiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/60 p-4">
          <div className="w-full max-w-md rounded-2xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-6 shadow-2xl">
            <h3 className="font-display text-xl font-extrabold">Tutup Shift &amp; Hitung Kas</h3>
            <p className="mt-1 text-xs text-[#5C7265]">
              Kas ekspektasi sistem:{" "}
              <strong className="tabular-nums text-[#1F3A2B]">
                {formatRp(shift?.expected_cash || 0)}
              </strong>
            </p>
            <label className="mt-4 block text-xs font-bold">
              Kas Tunai Aktual di Laci (Rp)
              <input
                type="number"
                value={actualCashInput}
                onChange={(e) => setActualCashInput(e.target.value)}
                className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5 text-base font-extrabold"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setCloseShiftModal(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2 text-xs font-bold"
              >
                Batal
              </button>
              <button
                onClick={handleCloseShift}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5D9668] px-4 py-2 text-xs font-bold text-white"
              >
                <CheckCircle2 className="h-4 w-4" />
                Konfirmasi Tutup Shift
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: DYNAMIC QRIS -> On Paid, auto-opens & prints 58mm Thermal Receipt */}
      {activeQris && (
        <QrisModal
          payment={activeQris.payment}
          orderNumber={activeQris.order.order_number}
          onClose={() => setActiveQris(null)}
          onPaid={() => {
            const paidOrder = { ...activeQris.order, payment_status: "paid" as const };
            const nextReceipt: ThermalReceiptData = {
              order: paidOrder,
              cashierName: staffName || shift?.cashier_name || "Kasir",
              paymentMethod: "QRIS DINAMIS",
              cashReceived: paidOrder.grand_total,
              autoPrint: autoPrintReceipt,
            };
            setActiveQris(null);
            setReceiptData(nextReceipt);
            setLastReceipt({ ...nextReceipt, autoPrint: false });
            setToast(
              `✅ QRIS ${paidOrder.order_number} LUNAS! Struk 58mm otomatis dicetak & masuk KDS.`
            );
            loadPosData();
          }}
        />
      )}

      {/* Mobile Sticky Bottom Cart Jump Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-[#477A52] bg-[#5D9668] px-4 py-3 text-white shadow-2xl lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-[#E5F3E7]">
              {needsTable
                ? selectedTable?.label || "Belum pilih meja"
                : "Take Away"}{" "}
              • {cart.reduce((s, c) => s + c.quantity, 0)} item
            </p>
            <p className="tabular-nums text-base font-extrabold">
              {formatRp(grandTotal)}
            </p>
          </div>
          <a
            href="#pos-cart-panel"
            className="rounded-xl bg-[#EE6C4D] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs"
          >
            Lihat Keranjang &amp; Bayar
          </a>
        </div>
      </div>

      {/* MODAL 5: 58MM THERMAL RECEIPT PREVIEW & AUTO-PRINT */}
      {receiptData && (
        <ThermalReceiptModal
          data={receiptData}
          onClose={() => {
            setReceiptData(null);
            if (needsTable && !selectedTableId) {
              setTablePickerOpen(true);
            }
          }}
        />
      )}
    </div>
  );
}
