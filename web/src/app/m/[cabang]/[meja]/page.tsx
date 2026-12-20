"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  Coffee,
  Minus,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Users,
  Utensils,
} from "lucide-react";
import { apiFetch, DEFAULT_CAFE_SLUG, formatRp, getWsBase } from "@/lib/api";
import type {
  Booking,
  CafeTable,
  Order,
  Payment,
  PublicMenuItem,
  PublicTableBootstrapResponse,
} from "@/lib/types";
import { QrisModal } from "@/components/QrisModal";

interface CartLine {
  menu: PublicMenuItem;
  quantity: number;
  selectedVariants: string[];
  allergyNote: string;
}

const PASTEL_ACCENTS = [
  "border-[#B8DABF] bg-[#E5F3E7]/45",
  "border-[#F5DF98] bg-[#FEF5D4]/45",
  "border-[#F3BFC2] bg-[#FCE4E4]/45",
  "border-[#B7D5F0] bg-[#E3F0FB]/45",
];

export default function CustomerQrTablePage({
  params,
}: {
  params: Promise<{ cabang: string; meja: string }>;
}) {
  const { cabang, meja } = use(params);

  const [bootstrap, setBootstrap] = useState<PublicTableBootstrapResponse | null>(null);
  const [branchTables, setBranchTables] = useState<CafeTable[]>([]);
  const [localOrders, setLocalOrders] = useState<Order[]>([]);
  const [lastBookingCode, setLastBookingCode] = useState<string | null>(null);
  const [menuItems, setMenuItems] = useState<PublicMenuItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"menu" | "booking" | "status">("menu");
  const [selectedCategory, setSelectedCategory] = useState<string>("Semua");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Order Mode: "dine_in" (Makan di Sini) | "takeaway" (Take Away)
  const [fulfillmentMode, setFulfillmentMode] = useState<"dine_in" | "takeaway">("dine_in");
  // Inside Dine-In: "reserve_online" (Pilih Meja untuk Reservasi Online) | "at_table_pin" (Sudah di Meja / PIN Sesi)
  const [dineInSubMode, setDineInSubMode] = useState<"reserve_online" | "at_table_pin">("reserve_online");

  // Table selection & reservation / takeaway customer details
  const [selectedTableId, setSelectedTableId] = useState<string>("");
  const [customerName, setCustomerName] = useState<string>("");
  const [customerPhone, setCustomerPhone] = useState<string>("");
  const [guestCount, setGuestCount] = useState<number>(2);
  const [arrivalTime, setArrivalTime] = useState<string>("16:00");
  const [pickupNote, setPickupNote] = useState<string>("Ambil Sekarang (~15 mnt)");

  const [sessionPin, setSessionPin] = useState("4821");
  const [promoCode, setPromoCode] = useState("BOTANI15");
  const [customerNote, setCustomerNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [activeQris, setActiveQris] = useState<{ payment: Payment; orderNumber: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    try {
      const [tableData, menuData] = await Promise.all([
        apiFetch<PublicTableBootstrapResponse>(
          `/public/${DEFAULT_CAFE_SLUG}/${cabang}/tables/${meja}`
        ),
        apiFetch<{ categories: string[]; items: PublicMenuItem[] }>(
          `/public/${DEFAULT_CAFE_SLUG}/${cabang}/menu`
        ),
      ]);
      setBootstrap(tableData);
      if (tableData.active_session?.session_pin) {
        setSessionPin(tableData.active_session.session_pin);
      }
      setCategories(["Semua", ...menuData.categories]);
      setMenuItems(menuData.items);

      // Load all tables in this branch for interactive table selection
      const tables = await apiFetch<CafeTable[]>(
        `/branches/${tableData.branch.id}/tables`
      );
      setBranchTables(tables);
      setSelectedTableId((prev) => {
        if (prev && tables.some((t) => t.id === prev)) return prev;
        const firstAvail = tables.find((t) => t.status === "available");
        return firstAvail?.id || tables[0]?.id || "";
      });
    } catch (e) {
      setFeedback({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat data meja",
      });
    }
  }, [cabang, meja]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!bootstrap?.branch.id) return;
    const ws = new WebSocket(`${getWsBase()}/ws/branches/${bootstrap.branch.id}`);
    ws.onmessage = () => loadData();
    return () => ws.close();
  }, [bootstrap?.branch.id, loadData]);

  const filteredMenu = useMemo(() => {
    return menuItems.filter((item) => {
      const matchesCat =
        selectedCategory === "Semua" || item.category === selectedCategory;
      const q = search.trim().toLowerCase();
      return (
        matchesCat &&
        (!q ||
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q))
      );
    });
  }, [menuItems, selectedCategory, search]);

  const mergedOrders = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of bootstrap?.orders || []) map.set(o.id, o);
    for (const o of localOrders) map.set(o.id, o);
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [bootstrap?.orders, localOrders]);

  const unpaidTotal = useMemo(
    () =>
      mergedOrders
        .filter((o) => o.payment_status !== "paid")
        .reduce((sum, o) => sum + o.grand_total, 0),
    [mergedOrders]
  );

  function getQty(menuId: string): number {
    return cart.find((c) => c.menu.id === menuId)?.quantity || 0;
  }

  function updateQty(menu: PublicMenuItem, delta: number) {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menu.id === menu.id);
      if (idx === -1 && delta > 0) {
        const defaultVars = menu.variants
          .filter((v) => v.is_default)
          .map((v) => v.option_name);
        return [
          ...prev,
          { menu, quantity: 1, selectedVariants: defaultVars, allergyNote: "" },
        ];
      }
      if (idx === -1) return prev;
      const nextQty = prev[idx].quantity + delta;
      if (nextQty <= 0) return prev.filter((c) => c.menu.id !== menu.id);
      const next = [...prev];
      next[idx] = { ...next[idx], quantity: nextQty };
      return next;
    });
  }

  function updateCartItemNote(menuId: string, note: string) {
    setCart((prev) =>
      prev.map((c) => (c.menu.id === menuId ? { ...c, allergyNote: note } : c))
    );
  }

  const cartItemCount = cart.reduce((acc, c) => acc + c.quantity, 0);
  const cartSubtotal = cart.reduce((acc, c) => acc + c.menu.price * c.quantity, 0);
  const selectedTableObj = branchTables.find((t) => t.id === selectedTableId);

  async function handleCallWaiter() {
    if (!bootstrap?.active_session) return;
    try {
      await apiFetch(`/table-sessions/${bootstrap.active_session.id}/call-waiter`, {
        method: "POST",
        body: JSON.stringify({
          message: `Tamu di ${bootstrap.table.label} membutuhkan bantuan pelayan`,
        }),
      });
      setFeedback({
        type: "ok",
        text: "Pelayan telah dipanggil ke meja Anda melalui notifikasi real-time!",
      });
    } catch (e) {
      setFeedback({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memanggil pelayan",
      });
    }
  }

  async function handleSubmitOrderAndPay(payWithQris: boolean) {
    if (!bootstrap || cart.length === 0) return;
    setModalError(null);

    // Validations based on fulfillmentMode
    if (fulfillmentMode === "takeaway") {
      if (!customerName.trim()) {
        setModalError("Mohon isi Nama Pemesan untuk pesanan Take Away.");
        return;
      }
    } else if (dineInSubMode === "reserve_online") {
      if (!selectedTableObj) {
        setModalError("Wajib pilih meja yang tersedia untuk reservasi makan di sini.");
        return;
      }
      if (selectedTableObj.status === "occupied") {
        setModalError(`${selectedTableObj.label} sedang terisi. Pilih meja lain yang tersedia.`);
        return;
      }
      if (guestCount > selectedTableObj.capacity) {
        setModalError(
          `Kapasitas ${selectedTableObj.label} maksimal ${selectedTableObj.capacity} orang.`
        );
        return;
      }
      if (!customerName.trim() || !customerPhone.trim()) {
        setModalError("Mohon isi Nama & No. WhatsApp untuk mengonfirmasi reservasi meja.");
        return;
      }
    } else {
      if (!bootstrap.active_session) {
        setModalError("Sesi meja aktif tidak ditemukan. Gunakan mode Reservasi Meja Online.");
        return;
      }
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      let createdOrder: Order;

      if (fulfillmentMode === "takeaway") {
        // 1. TAKE AWAY ORDER (No table needed, 0% Service Charge)
        const noteCombined = [
          `Take Away a.n. ${customerName.trim()}`,
          customerPhone.trim() ? `WA: ${customerPhone.trim()}` : null,
          `Ambil: ${pickupNote}`,
          customerNote.trim() || null,
        ]
          .filter(Boolean)
          .join(" • ");

        createdOrder = await apiFetch<Order>("/orders", {
          method: "POST",
          body: JSON.stringify({
            branch_id: bootstrap.branch.id,
            order_type: "takeaway",
            table_label: `Take Away • ${customerName.trim()}`,
            promo_code: promoCode.trim() || null,
            customer_note: noteCombined,
            items: cart.map((c) => ({
              menu_id: c.menu.id,
              quantity: c.quantity,
              selected_variants: c.selectedVariants,
              allergy_note: c.allergyNote || null,
            })),
          }),
        });
      } else if (dineInSubMode === "reserve_online" && selectedTableObj) {
        // 2. DINE-IN ONLINE RESERVATION + PRE-ORDER
        const todayStr = new Date().toISOString().split("T")[0];
        let startDate = new Date(`${todayStr}T${arrivalTime}:00+07:00`);
        if (isNaN(startDate.getTime()) || startDate.getTime() < Date.now()) {
          startDate = new Date(Date.now() + 60 * 60 * 1000);
        }

        const preorderText = cart
          .map((c) =>
            c.allergyNote.trim()
              ? `${c.quantity}x ${c.menu.name} (${c.allergyNote.trim()})`
              : `${c.quantity}x ${c.menu.name}`
          )
          .join(", ");

        const booking = await apiFetch<Booking>("/bookings", {
          method: "POST",
          body: JSON.stringify({
            branch_id: bootstrap.branch.id,
            table_id: selectedTableObj.id,
            customer_name: customerName.trim(),
            customer_phone: customerPhone.trim(),
            guest_count: guestCount,
            start_time: startDate.toISOString(),
            duration_minutes: 120,
            dp_amount: 0,
            preorder_summary: preorderText,
            notes: customerNote.trim() || null,
          }),
        });
        setLastBookingCode(booking.booking_code);

        createdOrder = await apiFetch<Order>("/orders", {
          method: "POST",
          body: JSON.stringify({
            branch_id: bootstrap.branch.id,
            order_type: "booking_preorder",
            booking_id: booking.id,
            table_label: `${selectedTableObj.label} (${booking.booking_code})`,
            promo_code: promoCode.trim() || null,
            customer_note: [
              `Reservasi ${booking.booking_code} • ${guestCount} org • Jam ${arrivalTime} WIB`,
              customerNote.trim() || null,
            ]
              .filter(Boolean)
              .join(" • "),
            items: cart.map((c) => ({
              menu_id: c.menu.id,
              quantity: c.quantity,
              selected_variants: c.selectedVariants,
              allergy_note: c.allergyNote || null,
            })),
          }),
        });
      } else {
        // 3. ALREADY AT TABLE (QR Session PIN Verification)
        createdOrder = await apiFetch<Order>("/orders", {
          method: "POST",
          body: JSON.stringify({
            branch_id: bootstrap.branch.id,
            order_type: "dine_in",
            table_session_id: bootstrap.active_session?.id,
            session_pin: sessionPin,
            promo_code: promoCode.trim() || null,
            customer_note: customerNote.trim() || null,
            items: cart.map((c) => ({
              menu_id: c.menu.id,
              quantity: c.quantity,
              selected_variants: c.selectedVariants,
              allergy_note: c.allergyNote || null,
            })),
          }),
        });
      }

      setLocalOrders((prev) => [createdOrder, ...prev]);
      setCart([]);
      setDrawerOpen(false);
      await loadData();
      setActiveTab("status");

      if (payWithQris) {
        const payment = await apiFetch<Payment>("/payments/qris", {
          method: "POST",
          body: JSON.stringify({ order_id: createdOrder.id, provider: "midtrans" }),
        });
        setActiveQris({ payment, orderNumber: createdOrder.order_number });
      } else {
        setFeedback({
          type: "ok",
          text:
            fulfillmentMode === "takeaway"
              ? `Pesanan Take Away ${createdOrder.order_number} berhasil dibuat (estimasi ~${createdOrder.estimated_minutes} mnt)!`
              : dineInSubMode === "reserve_online"
              ? `Meja ${selectedTableObj?.label} berhasil direservasi & pesanan ${createdOrder.order_number} tercatat!`
              : `Pesanan ${createdOrder.order_number} dikirim ke dapur (estimasi ~${createdOrder.estimated_minutes} menit)!`,
        });
      }
    } catch (e) {
      setModalError(e instanceof Error ? e.message : "Gagal membuat pesanan");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePayExistingOrder(order: Order) {
    try {
      const payment = await apiFetch<Payment>("/payments/qris", {
        method: "POST",
        body: JSON.stringify({ order_id: order.id, provider: "midtrans" }),
      });
      setActiveQris({ payment, orderNumber: order.order_number });
    } catch (e) {
      setFeedback({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal membuat QRIS",
      });
    }
  }

  const statusBadge = (status: Order["status"]) => {
    const map: Record<string, { label: string; cls: string }> = {
      received: { label: "Diterima Dapur", cls: "bg-[#E3F0FB] text-[#2563EB]" },
      preparing: { label: "Sedang Dibuat", cls: "bg-[#FEF5D4] text-[#B45309]" },
      ready: { label: "Siap Diantar", cls: "bg-[#E5F3E7] text-[#2F855A]" },
      served: { label: "Selesai", cls: "bg-[#E5F3E7] text-[#1F3A2B]" },
      cancelled: { label: "Dibatalkan", cls: "bg-[#FCE4E4] text-[#DC2626]" },
    };
    return map[status] || { label: status, cls: "bg-gray-100 text-gray-700" };
  };

  return (
    <div className="min-h-screen bg-[#FDFCF6] pb-28 text-[#1F3A2B]">
      {/* Compact Brand Bar */}
      <div className="bg-[#5D9668] px-4 py-2.5 text-white">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2 text-xs font-extrabold">
            <Coffee className="h-4 w-4" />
            <span>Pendopo Coffee</span>
          </Link>
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold">
            Pesan Online &amp; QR Meja
          </span>
        </div>
      </div>

      <main className="mx-auto max-w-xl px-4 pt-4">
        {/* Session Banner Card */}
        <section className="rounded-2xl border-2 border-[#B8DABF] bg-[#E5F3E7] p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#477A52]">
                {bootstrap?.branch.name || `Cabang ${cabang}`}
              </p>
              <h1 className="font-display mt-0.5 text-2xl font-extrabold text-[#1F3A2B]">
                Selamat Datang! 🍵
              </h1>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#2F855A] shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-[#2F855A]" />
              Buka Sekarang
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-white px-3.5 py-2.5 text-xs shadow-2xs">
            <span className="font-extrabold text-[#1F3A2B]">
              {fulfillmentMode === "takeaway"
                ? "Mode: Take Away (Bawa Pulang)"
                : dineInSubMode === "reserve_online"
                ? `Makan di Sini • ${selectedTableObj?.label || "Pilih Meja"}`
                : `${bootstrap?.table.label || `Meja ${meja}`} • Sesi Aktif (Minta PIN di Kasir/Struk)`}
            </span>
            <button
              onClick={() => setDrawerOpen(true)}
              className="ml-auto rounded-full bg-[#E5F3E7] px-2.5 py-0.5 text-[11px] font-bold text-[#477A52] hover:bg-[#5D9668] hover:text-white"
            >
              Ubah Mode / Meja
            </button>
          </div>
        </section>

        {feedback && (
          <div
            className={`mt-3 flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-bold ${
              feedback.type === "ok"
                ? "border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B]"
                : "border-[#F3BFC2] bg-[#FCE4E4] text-[#DC2626]"
            }`}
          >
            <span>{feedback.text}</span>
            <button onClick={() => setFeedback(null)} className="ml-3">
              ✕
            </button>
          </div>
        )}

        {/* 3-Tab Navigation */}
        <div className="mt-4 grid grid-cols-3 rounded-2xl border border-[#DCE7DD] bg-white p-1.5 text-xs font-bold shadow-2xs">
          {[
            { id: "menu", label: "Menu & Order" },
            { id: "booking", label: "Booking Meja" },
            { id: "status", label: `Status (${mergedOrders.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as "menu" | "booking" | "status")}
              className={`rounded-xl py-2.5 transition ${
                activeTab === tab.id
                  ? "bg-[#5D9668] text-white shadow-xs"
                  : "text-[#5C7265] hover:text-[#1F3A2B]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: MENU & ORDER */}
        {activeTab === "menu" && (
          <div className="mt-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D9668]" />
              <input
                type="text"
                placeholder="Cari Kopi Susu Warga, Matcha, Sate Maranggi, Pasta..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-2xl border border-[#DCE7DD] bg-white py-3 pl-10 pr-4 text-sm focus:border-[#5D9668] focus:outline-none"
              />
            </div>

            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 rounded-full border px-4 py-1.5 text-xs font-bold transition ${
                    selectedCategory === cat
                      ? "border-[#5D9668] bg-[#5D9668] text-white"
                      : "border-[#B8DABF] bg-white text-[#477A52] hover:bg-[#E5F3E7]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-3">
              {filteredMenu.map((item, idx) => {
                const qty = getQty(item.id);
                const tint = PASTEL_ACCENTS[idx % PASTEL_ACCENTS.length];
                return (
                  <article
                    key={item.id}
                    className={`flex gap-3.5 rounded-2xl border-2 p-3.5 shadow-2xs transition ${tint}`}
                  >
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border-2 border-white bg-white">
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                      {!item.is_available && (
                        <div className="absolute inset-0 flex items-center justify-center bg-[#1F3A2B]/75 text-[10px] font-extrabold text-white">
                          HABIS
                        </div>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.is_best_seller && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#EE6C4D] px-2.5 py-0.5 text-[10px] font-bold text-white">
                            <Sparkles className="h-2.5 w-2.5" />
                            Favorit
                          </span>
                        )}
                        <span className="text-[11px] font-semibold text-[#5C7265]">
                          ~{item.prep_minutes} mnt
                        </span>
                      </div>

                      <h3 className="font-display mt-1 text-base font-extrabold leading-snug text-[#1F3A2B]">
                        {item.name}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 text-xs text-[#5C7265]">
                        {item.description}
                      </p>

                      {item.allergens.length > 0 && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#B45309]">
                          <AlertTriangle className="h-3 w-3" />
                          Alergen: {item.allergens.join(", ")}
                        </p>
                      )}

                      <div className="mt-auto flex items-center justify-between pt-2.5">
                        <span className="tabular-nums text-sm font-extrabold text-[#1F3A2B]">
                          {formatRp(item.price)}
                        </span>

                        {!item.is_available ? (
                          <span className="rounded-full bg-[#FCE4E4] px-2.5 py-1 text-xs font-bold text-[#DC2626]">
                            Habis
                          </span>
                        ) : qty === 0 ? (
                          <button
                            onClick={() => updateQty(item, 1)}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#5D9668] px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-[#477A52]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Tambah
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#5D9668] bg-white p-1">
                            <button
                              type="button"
                              aria-label="Kurangi jumlah"
                              onClick={() => updateQty(item, -1)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E5F3E7] text-[#1F3A2B]"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="tabular-nums min-w-[1.5rem] text-center text-xs font-extrabold">
                              {qty}
                            </span>
                            <button
                              type="button"
                              aria-label="Tambah jumlah"
                              onClick={() => updateQty(item, 1)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EE6C4D] text-white"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: BOOKING */}
        {activeTab === "booking" && (
          <div className="mt-4 rounded-2xl border-2 border-[#B8DABF] bg-white p-5">
            <h2 className="font-display text-lg font-extrabold">
              Reservasi Meja Pendopo Coffee
            </h2>
            <p className="mt-1 text-xs text-[#5C7265]">
              {bootstrap?.branch.dp_refund_policy}
            </p>
            <Link
              href={`/booking?branch=${cabang}`}
              className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-[#EE6C4D] px-4 py-3 text-sm font-bold text-white hover:bg-[#DC5A3B]"
            >
              Buka Denah Meja &amp; Buat Booking
            </Link>
          </div>
        )}

        {/* TAB 3: STATUS */}
        {activeTab === "status" && (
          <div className="mt-4 space-y-3">
            {lastBookingCode && (
              <div className="rounded-2xl border-2 border-[#B8DABF] bg-[#E5F3E7] p-4 text-xs">
                <p className="font-extrabold text-[#477A52]">
                  Kode Reservasi Meja Anda: <span className="text-sm text-[#1F3A2B]">{lastBookingCode}</span>
                </p>
                <p className="mt-0.5 text-[#5C7265]">
                  Tunjukkan kode ini saat tiba di Pendopo Coffee agar pesanan segera disiapkan.
                </p>
              </div>
            )}

            <div className="flex items-center justify-between rounded-2xl border-2 border-[#F5DF98] bg-[#FEF5D4] p-4">
              <div>
                <p className="text-xs font-semibold text-[#92400E]">
                  Total Tagihan Belum Lunas
                </p>
                <p className="tabular-nums text-2xl font-extrabold text-[#1F3A2B]">
                  {formatRp(unpaidTotal)}
                </p>
              </div>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-[#477A52]">
                Live WebSocket
              </span>
            </div>

            {mergedOrders.map((ord) => {
              const badge = statusBadge(ord.status);
              return (
                <div
                  key={ord.id}
                  className="rounded-2xl border border-[#DCE7DD] bg-white p-4 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="tabular-nums text-sm font-extrabold">
                        {ord.order_number}{" "}
                        <span className="text-xs font-semibold text-[#5D9668]">
                          • {ord.table_label || ord.order_type}
                        </span>
                      </p>
                      <p className="flex items-center gap-1 text-[11px] text-[#5C7265]">
                        <Clock className="h-3 w-3" />
                        Estimasi siap: ~{ord.estimated_minutes} menit
                      </p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>

                  <ul className="mt-3 space-y-1.5 border-t border-[#DCE7DD] pt-3 text-xs">
                    {ord.items.map((it) => (
                      <li key={it.id} className="flex justify-between gap-2">
                        <div>
                          <span>
                            <strong>{it.quantity}×</strong> {it.menu_name}
                          </span>
                          {it.allergy_note && (
                            <span className="block text-[11px] font-semibold text-[#B45309]">
                              Catatan: {it.allergy_note}
                            </span>
                          )}
                        </div>
                        <span className="tabular-nums shrink-0 font-bold">
                          {formatRp(it.unit_price * it.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3 flex items-center justify-between border-t border-[#DCE7DD] pt-3">
                    <div>
                      <p className="text-[11px] text-[#5C7265]">
                        Total {ord.order_type === "takeaway" ? "(Tanpa Service Charge)" : "(Incl. PBJT & Service)"}
                      </p>
                      <p className="tabular-nums text-base font-extrabold">
                        {formatRp(ord.grand_total)}
                      </p>
                    </div>
                    {ord.payment_status === "paid" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E5F3E7] px-3 py-1 text-xs font-bold text-[#2F855A]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Lunas
                      </span>
                    ) : (
                      <button
                        onClick={() => handlePayExistingOrder(ord)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-2 text-xs font-bold text-white"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        Bayar QRIS
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Sticky Bottom Bar Vibrant Matcha */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-[#477A52] bg-[#5D9668] px-4 py-3 text-white shadow-2xl">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium text-[#E5F3E7]">
              {cartItemCount > 0 ? `${cartItemCount} item di keranjang` : "Keranjang kosong"}
            </p>
            <p className="tabular-nums text-base font-extrabold">{formatRp(cartSubtotal)}</p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              onClick={handleCallWaiter}
              className="inline-flex items-center gap-1 rounded-xl bg-white/20 px-2.5 py-2 text-xs font-bold text-white hover:bg-white/30 sm:px-3"
            >
              <BellRing className="h-3.5 w-3.5" />
              Pelayan
            </button>

            <button
              disabled={cartItemCount === 0}
              onClick={() => {
                setModalError(null);
                setDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#EE6C4D] px-3.5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#DC5A3B] disabled:opacity-40 sm:px-4"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>Bayar</span>
              <span className="hidden sm:inline">&amp; Konfirmasi</span>
            </button>
          </div>
        </div>
      </div>

      {/* Checkout Drawer: 2 Pilihan (Makan di Sini + Pilih Meja Reservasi | Take Away) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#1F3A2B]/65 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-5 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
              <div>
                <h3 className="font-display text-lg font-extrabold">
                  Konfirmasi Pesanan
                </h3>
                <p className="text-[11px] text-[#5C7265]">
                  Pilih jenis pesanan: Makan di Sini (pilih meja) atau Take Away
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup keranjang"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-[#5C7265] hover:bg-[#E5F3E7]"
              >
                ✕
              </button>
            </div>

            {/* 1. Order Items Summary + Per-Menu Note */}
            <div className="mt-3 max-h-48 space-y-2 overflow-y-auto pr-0.5">
              {cart.map((line) => (
                <div
                  key={line.menu.id}
                  className="rounded-xl border border-[#B8DABF] bg-[#E5F3E7]/50 px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-[#1F3A2B]">
                      {line.quantity}× {line.menu.name}
                    </p>
                    <span className="tabular-nums font-extrabold">
                      {formatRp(line.menu.price * line.quantity)}
                    </span>
                  </div>
                  <input
                    type="text"
                    placeholder="Catatan menu ini (mis. less ice, kurang gula, tidak pedas...)"
                    value={line.allergyNote}
                    onChange={(e) =>
                      updateCartItemNote(line.menu.id, e.target.value)
                    }
                    className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-white px-2.5 py-1.5 text-[11px] text-[#1F3A2B] placeholder:text-[#8A9B90] focus:border-[#5D9668] focus:outline-none"
                  />
                </div>
              ))}
            </div>

            {/* 2. TWO MAIN CHOICES: Makan di Sini vs Take Away */}
            <div className="mt-4">
              <p className="mb-1.5 text-xs font-extrabold text-[#1F3A2B]">
                Pilih Cara Menikmati Pesanan
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setFulfillmentMode("dine_in");
                    setModalError(null);
                  }}
                  className={`flex items-center justify-center gap-2 rounded-xl border-2 py-3 text-xs font-extrabold transition ${
                    fulfillmentMode === "dine_in"
                      ? "border-[#5D9668] bg-[#5D9668] text-white shadow-xs"
                      : "border-[#DCE7DD] bg-white text-[#5C7265] hover:border-[#5D9668]"
                  }`}
                >
                  <Utensils className="h-4 w-4" />
                  Makan di Sini
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFulfillmentMode("takeaway");
                    setModalError(null);
                  }}
                  className={`flex items-center justify-center gap-2 rounded-xl border-2 py-3 text-xs font-extrabold transition ${
                    fulfillmentMode === "takeaway"
                      ? "border-[#EE6C4D] bg-[#EE6C4D] text-white shadow-xs"
                      : "border-[#DCE7DD] bg-white text-[#5C7265] hover:border-[#EE6C4D]"
                  }`}
                >
                  <ShoppingBag className="h-4 w-4" />
                  Take Away
                </button>
              </div>
            </div>

            {/* 3A. DINE-IN FLOW (Wajib Pilih Meja untuk Reservasi Online / atau PIN jika sudah duduk) */}
            {fulfillmentMode === "dine_in" && (
              <div className="mt-4 space-y-3 rounded-2xl border border-[#B8DABF] bg-white p-3.5 text-xs">
                <div className="grid grid-cols-2 rounded-xl bg-[#FDFCF6] p-1 font-bold">
                  <button
                    type="button"
                    onClick={() => setDineInSubMode("reserve_online")}
                    className={`rounded-lg py-2 text-[11px] transition ${
                      dineInSubMode === "reserve_online"
                        ? "bg-[#E5F3E7] text-[#1F3A2B] shadow-2xs"
                        : "text-[#5C7265]"
                    }`}
                  >
                    Reservasi Meja Online
                  </button>
                  <button
                    type="button"
                    onClick={() => setDineInSubMode("at_table_pin")}
                    className={`rounded-lg py-2 text-[11px] transition ${
                      dineInSubMode === "at_table_pin"
                        ? "bg-[#E5F3E7] text-[#1F3A2B] shadow-2xs"
                        : "text-[#5C7265]"
                    }`}
                  >
                    Sudah Duduk (PIN Meja)
                  </button>
                </div>

                {dineInSubMode === "reserve_online" ? (
                  <>
                    <div>
                      <p className="mb-1.5 font-extrabold text-[#1F3A2B]">
                        Pilih Meja untuk Reservasi <span className="text-[#EE6C4D]">*</span>
                      </p>
                      <div className="grid max-h-40 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
                        {branchTables.map((t) => {
                          const isOccupied = t.status === "occupied";
                          const isSelected = selectedTableId === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              disabled={isOccupied}
                              onClick={() => setSelectedTableId(t.id)}
                              className={`rounded-xl border-2 p-2.5 text-left transition ${
                                isSelected
                                  ? "border-[#EE6C4D] bg-[#FEF5D4] shadow-2xs"
                                  : isOccupied
                                  ? "cursor-not-allowed border-[#DCE7DD] bg-[#FCE4E4]/40 opacity-50"
                                  : "border-[#B8DABF] bg-[#E5F3E7]/50 hover:bg-[#E5F3E7]"
                              }`}
                            >
                              <p className="truncate font-extrabold text-[#1F3A2B]">
                                {t.label}
                              </p>
                              <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-[#5C7265]">
                                <Users className="h-3 w-3 text-[#5D9668]" />
                                {t.capacity} org •{" "}
                                <span
                                  className={
                                    isOccupied
                                      ? "font-bold text-[#DC2626]"
                                      : isSelected
                                      ? "font-bold text-[#EE6C4D]"
                                      : "font-bold text-[#2F855A]"
                                  }
                                >
                                  {isOccupied
                                    ? "Terisi"
                                    : isSelected
                                    ? "Dipilih ✓"
                                    : "Kosong"}
                                </span>
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <label className="font-bold">
                        Nama Pemesan <span className="text-[#EE6C4D]">*</span>
                        <input
                          type="text"
                          placeholder="Nama lengkap"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                        />
                      </label>
                      <label className="font-bold">
                        No. WhatsApp <span className="text-[#EE6C4D]">*</span>
                        <input
                          type="tel"
                          placeholder="0812-xxxx-xxxx"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <label className="font-bold">
                        Jumlah Tamu
                        <select
                          value={guestCount}
                          onChange={(e) => setGuestCount(Number(e.target.value))}
                          className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-bold"
                        >
                          {[1, 2, 3, 4, 6, 8].map((n) => (
                            <option key={n} value={n}>
                              {n} Orang
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="font-bold">
                        Jam Kedatangan
                        <div className="mt-1 flex items-center gap-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2">
                          <CalendarClock className="h-3.5 w-3.5 text-[#5D9668]" />
                          <select
                            value={arrivalTime}
                            onChange={(e) => setArrivalTime(e.target.value)}
                            className="w-full bg-transparent font-bold focus:outline-none"
                          >
                            <option value="11:00">11:00 WIB</option>
                            <option value="14:00">14:00 WIB</option>
                            <option value="16:00">16:00 WIB</option>
                            <option value="18:30">18:30 WIB</option>
                            <option value="20:00">20:00 WIB</option>
                          </select>
                        </div>
                      </label>
                    </div>
                  </>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[11px] text-[#5C7265]">
                      Khusus tamu yang sudah duduk di{" "}
                      <strong className="text-[#1F3A2B]">
                        {bootstrap?.table.label || `Meja ${meja}`}
                      </strong>
                      . Masukkan PIN 4 digit dari struk atau kasir.
                    </p>
                    <label className="block font-bold">
                      PIN Sesi Meja Aktif
                      <input
                        type="text"
                        maxLength={4}
                        value={sessionPin}
                        onChange={(e) => setSessionPin(e.target.value)}
                        className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-sm font-extrabold tracking-widest"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* 3B. TAKE AWAY FLOW */}
            {fulfillmentMode === "takeaway" && (
              <div className="mt-4 space-y-3 rounded-2xl border border-[#F3BFC2] bg-white p-3.5 text-xs">
                <p className="rounded-lg bg-[#FEF5D4] px-3 py-1.5 text-[11px] font-bold text-[#92400E]">
                  Take Away bebas Service Charge (0%). Pesanan disiapkan dalam kemasan bawa pulang.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="font-bold">
                    Nama Pemesan <span className="text-[#EE6C4D]">*</span>
                    <input
                      type="text"
                      placeholder="Nama untuk dipanggil"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                  <label className="font-bold">
                    No. WhatsApp (Opsional)
                    <input
                      type="tel"
                      placeholder="0812-xxxx-xxxx"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                </div>
                <label className="block font-bold">
                  Waktu Pengambilan
                  <select
                    value={pickupNote}
                    onChange={(e) => setPickupNote(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-bold"
                  >
                    <option value="Ambil Sekarang (~15 mnt)">Ambil Sekarang (~15 menit)</option>
                    <option value="30 Menit Lagi">30 Menit Lagi</option>
                    <option value="1 Jam Lagi">1 Jam Lagi</option>
                  </select>
                </label>
              </div>
            )}

            {/* 4. Promo & Notes */}
            <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
              <label className="font-bold">
                Kode Promo
                <div className="relative mt-1">
                  <Tag className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#EE6C4D]" />
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    className="w-full rounded-xl border border-[#DCE7DD] bg-white py-2 pl-8 pr-3 text-xs font-bold uppercase"
                  />
                </div>
              </label>

              <label className="font-bold">
                Catatan Alergi / Permintaan
                <input
                  type="text"
                  placeholder="Less ice, sambal pisah..."
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 text-xs"
                />
              </label>
            </div>

            {modalError && (
              <div className="mt-3 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] px-3.5 py-2.5 text-xs font-bold text-[#DC2626]">
                {modalError}
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                disabled={submitting}
                onClick={() => handleSubmitOrderAndPay(false)}
                className="rounded-xl border-2 border-[#5D9668] bg-white px-3 py-3 text-xs font-bold text-[#1F3A2B] hover:bg-[#E5F3E7] disabled:opacity-50"
              >
                {fulfillmentMode === "dine_in" && dineInSubMode === "reserve_online"
                  ? "Reservasi & Bayar Kasir"
                  : "Kirim & Bayar Nanti"}
              </button>
              <button
                disabled={submitting}
                onClick={() => handleSubmitOrderAndPay(true)}
                className="rounded-xl bg-[#EE6C4D] px-3 py-3 text-xs font-extrabold text-white shadow-xs hover:bg-[#DC5A3B] disabled:opacity-50"
              >
                {submitting
                  ? "Memproses..."
                  : fulfillmentMode === "dine_in" && dineInSubMode === "reserve_online"
                  ? "Reservasi & Bayar QRIS"
                  : "Kirim & Bayar QRIS"}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeQris && (
        <QrisModal
          payment={activeQris.payment}
          orderNumber={activeQris.orderNumber}
          onClose={() => setActiveQris(null)}
          onPaid={() => {
            setLocalOrders((prev) =>
              prev.map((o) =>
                o.order_number === activeQris.orderNumber
                  ? { ...o, payment_status: "paid" }
                  : o
              )
            );
            loadData();
          }}
        />
      )}
    </div>
  );
}
