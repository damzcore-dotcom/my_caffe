"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  MapPin,
  Minus,
  Navigation,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { apiFetch, DEFAULT_CAFE_SLUG, formatRp, formatTimeWib } from "@/lib/api";
import type {
  Booking,
  Branch,
  BranchFloorLayoutResponse,
  CafeTable,
  FloorLandmark,
  Order,
  Payment,
  PublicMenuItem,
} from "@/lib/types";
import { QrisModal } from "@/components/QrisModal";
import { FloorPlanCanvas } from "@/components/FloorPlanCanvas";

interface PublicBookingMapLookup {
  booking_code: string;
  customer_name: string;
  guest_count: number;
  status: string;
  start_time: string;
  end_time: string;
  dp_amount: number;
  dp_paid: boolean;
  preorder_summary?: string | null;
  branch_id: string;
  branch_name: string;
  branch_address: string;
  branch_city: string;
  table_id: string;
  table_code: string;
  table_label: string;
  floor: string;
  capacity: number;
  floors: string[];
  tables: CafeTable[];
  landmarks: FloorLandmark[];
}

interface PreorderLine {
  menu: PublicMenuItem;
  quantity: number;
  note: string;
}

function PublicBookingContent() {
  const searchParams = useSearchParams();
  const initialBranch = searchParams.get("branch") || "purwakarta";
  const initialGuests = Number(searchParams.get("guests") || 2);
  const initialFacility = searchParams.get("facility") || "";
  const initialCode = (searchParams.get("code") || "").trim().toUpperCase();
  const initialTabParam = searchParams.get("tab");

  const [pageMode, setPageMode] = useState<"reserve" | "map">(
    initialCode || initialTabParam === "map" ? "map" : "reserve"
  );
  const [lookupCode, setLookupCode] = useState(initialCode);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<PublicBookingMapLookup | null>(null);
  const [copiedMapLink, setCopiedMapLink] = useState(false);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedSlug, setSelectedSlug] = useState(initialBranch);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [landmarks, setLandmarks] = useState<FloorLandmark[]>([]);
  const [selectedTableId, setSelectedTableId] = useState("");

  // Menu catalog for interactive Pre-Order
  const [menuItems, setMenuItems] = useState<PublicMenuItem[]>([]);
  const [menuCategories, setMenuCategories] = useState<string[]>([]);
  const [selectedMenuCat, setSelectedMenuCat] = useState("Favorit");
  const [menuSearch, setMenuSearch] = useState("");

  // 2-Mode Booking Choice: "at_venue" (Pesan di Tempat) | "preorder" (Pre-Order Sekarang)
  const [orderOption, setOrderOption] = useState<"at_venue" | "preorder">("at_venue");
  const [preorderCart, setPreorderCart] = useState<PreorderLine[]>([]);
  const [paymentChoice, setPaymentChoice] = useState<"dp50" | "full">("full");

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [guestCount, setGuestCount] = useState(initialGuests);
  const [dateStr, setDateStr] = useState(() => new Date().toISOString().split("T")[0]);
  const [timeStr, setTimeStr] = useState("16:00");
  const [notes, setNotes] = useState(
    initialFacility ? `Reservasi Fasilitas: ${initialFacility}` : ""
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<{
    booking: Booking;
    order?: Order | null;
  } | null>(null);
  const [activeQris, setActiveQris] = useState<{
    payment: Payment;
    orderNumber: string;
  } | null>(null);

  useEffect(() => {
    apiFetch<{ tenant?: { multi_branch_enabled?: boolean }; branches: Branch[] }>(
      `/public/${DEFAULT_CAFE_SLUG}/branches`
    )
      .then((res) => {
        setBranches(res.branches);
        if (res.branches.length > 0) {
          setSelectedSlug((prev) =>
            res.branches.some((b) => b.slug === prev) ? prev : res.branches[0].slug
          );
        }
      })
      .catch(() => {});
  }, []);

  const activeBranch =
    branches.find((b) => b.slug === selectedSlug) || branches[0];

  const fetchBookingMap = useCallback(async (codeToSearch: string) => {
    const clean = codeToSearch.trim().toUpperCase();
    if (!clean) {
      setLookupError("Masukkan kode reservasi Anda (contoh: BK-PWK-2041).");
      return;
    }
    setLookupLoading(true);
    setLookupError(null);
    try {
      const res = await apiFetch<PublicBookingMapLookup>(
        `/public/bookings/lookup?code=${encodeURIComponent(clean)}`
      );
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      setLookupError(
        err instanceof Error
          ? err.message
          : "Kode reservasi tidak ditemukan. Periksa kembali kode Anda."
      );
    } finally {
      setLookupLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode) {
      fetchBookingMap(initialCode);
    }
  }, [initialCode, fetchBookingMap]);

  function copyReservationMapLink(code: string) {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/booking?code=${encodeURIComponent(code)}`;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(url).catch(() => {});
    } else {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedMapLink(true);
    setTimeout(() => setCopiedMapLink(false), 2600);
  }

  const loadBranchData = useCallback(async () => {
    if (!activeBranch) return;
    try {
      const [layoutRes, menuRes] = await Promise.all([
        apiFetch<BranchFloorLayoutResponse>(`/branches/${activeBranch.id}/floor-layout`),
        apiFetch<{ categories: string[]; items: PublicMenuItem[] }>(
          `/public/${DEFAULT_CAFE_SLUG}/${activeBranch.slug}/menu`
        ),
      ]);
      const tablesRes = layoutRes.tables || [];
      setTables(tablesRes);
      setLandmarks(layoutRes.landmarks || []);
      setMenuItems(menuRes.items);
      setMenuCategories(["Favorit", ...menuRes.categories]);

      const firstAvail = tablesRes.find(
        (t) => t.status === "available" && t.capacity >= guestCount
      );
      if (firstAvail) setSelectedTableId(firstAvail.id);
      else if (tablesRes[0]) setSelectedTableId(tablesRes[0].id);
    } catch {
      // ignore
    }
  }, [activeBranch, guestCount]);

  useEffect(() => {
    loadBranchData();
  }, [loadBranchData]);

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menuItems
      .filter((item) => {
        if (!item.is_available) return false;
        if (q) {
          return (
            item.name.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q)
          );
        }
        return selectedMenuCat === "Favorit"
          ? item.is_best_seller
          : item.category === selectedMenuCat;
      })
      .slice(0, 18);
  }, [menuItems, selectedMenuCat, menuSearch]);

  function stepPreorder(menu: PublicMenuItem, delta: number) {
    setPreorderCart((prev) => {
      const idx = prev.findIndex((p) => p.menu.id === menu.id);
      if (idx === -1 && delta > 0) return [...prev, { menu, quantity: 1, note: "" }];
      if (idx === -1) return prev;
      const nextQty = prev[idx].quantity + delta;
      if (nextQty <= 0) return prev.filter((p) => p.menu.id !== menu.id);
      const copy = [...prev];
      copy[idx] = { ...copy[idx], quantity: nextQty };
      return copy;
    });
  }

  function updatePreorderNote(menuId: string, note: string) {
    setPreorderCart((prev) =>
      prev.map((p) => (p.menu.id === menuId ? { ...p, note } : p))
    );
  }

  const preorderItemCount = preorderCart.reduce((s, p) => s + p.quantity, 0);
  const preorderSubtotal = preorderCart.reduce(
    (s, p) => s + p.menu.price * p.quantity,
    0
  );
  const svcBps = activeBranch?.service_charge_bps ?? 500;
  const pbjtBps = activeBranch?.pbjt_rate_bps ?? 1000;
  const estService =
    activeBranch?.service_borne_by === "cafe"
      ? 0
      : Math.floor((preorderSubtotal * svcBps) / 10000);
  const estPbjt =
    activeBranch?.pbjt_borne_by === "cafe"
      ? 0
      : Math.floor(((preorderSubtotal + estService) * pbjtBps) / 10000);
  const preorderGrandTotal = preorderSubtotal + estService + estPbjt;

  // Configurable Booking Fee Meja (from Branch Settings) + Separate Pre-Order Menu Calculation:
  // - Pesan di Tempat: Booking Fee Meja (default Rp50.000, configurable in Admin)
  // - Pre-Order Sekarang:
  //   - Lunas 100%: Booking Fee Meja + 100% Total Pre-Order Menu & Pajak
  //   - DP 50% Menu: Booking Fee Meja + 50% Total Pre-Order Menu & Pajak (sisa 50% menu dibayar di kasir)
  const bookingFeeAmount = Math.max(0, activeBranch?.booking_fee_amount ?? 50000);
  const bookingFeeMode =
    activeBranch?.booking_fee_mode === "table_fee" ? "table_fee" : "deposit";
  const menuPayableNow =
    orderOption === "preorder" && preorderCart.length > 0
      ? paymentChoice === "full"
        ? preorderGrandTotal
        : Math.ceil(preorderGrandTotal / 2)
      : 0;
  const remainingMenuAtCashier =
    orderOption === "preorder" && preorderCart.length > 0
      ? Math.max(0, preorderGrandTotal - menuPayableNow)
      : 0;
  const totalCombinedOrder =
    bookingFeeAmount +
    (orderOption === "preorder" && preorderCart.length > 0 ? preorderGrandTotal : 0);
  const payableNow = bookingFeeAmount + menuPayableNow;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBranch || !selectedTableId) return;
    if (orderOption === "preorder" && preorderCart.length === 0) {
      setError("Pilih minimal 1 menu untuk Pre-Order, atau ganti ke 'Pesan Menu di Tempat'.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      let startDate = new Date(`${dateStr}T${timeStr}:00+07:00`);
      if (isNaN(startDate.getTime()) || startDate.getTime() < Date.now()) {
        startDate = new Date(Date.now() + 60 * 60 * 1000);
      }

      const preorderSummary =
        orderOption === "preorder" && preorderCart.length > 0
          ? preorderCart
              .map((c) =>
                c.note.trim()
                  ? `${c.quantity}x ${c.menu.name} (${c.note.trim()})`
                  : `${c.quantity}x ${c.menu.name}`
              )
              .join(", ")
          : null;

      const booking = await apiFetch<Booking>("/bookings", {
        method: "POST",
        body: JSON.stringify({
          branch_id: activeBranch.id,
          table_id: selectedTableId,
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim(),
          guest_count: guestCount,
          start_time: startDate.toISOString(),
          duration_minutes: 120,
          dp_amount: payableNow,
          preorder_summary: preorderSummary,
          notes: notes.trim() || null,
        }),
      });

      let createdOrder: Order | null = null;
      if (orderOption === "preorder" && preorderCart.length > 0) {
        createdOrder = await apiFetch<Order>("/orders", {
          method: "POST",
          body: JSON.stringify({
            branch_id: activeBranch.id,
            order_type: "booking_preorder",
            booking_id: booking.id,
            table_label: `${booking.table_label} (${booking.booking_code})`,
            customer_note: [
              `Pre-Order Reservasi ${booking.booking_code} • Jam ${timeStr} WIB`,
              notes.trim() || null,
            ]
              .filter(Boolean)
              .join(" • "),
            items: preorderCart.map((c) => ({
              menu_id: c.menu.id,
              quantity: c.quantity,
              allergy_note: c.note.trim() || null,
            })),
          }),
        });

        // Open dynamic QRIS immediately for Pre-Order checkout (exact server-verified Booking Fee + payment_plan)
        const payment = await apiFetch<Payment>("/payments/qris", {
          method: "POST",
          body: JSON.stringify({
            order_id: createdOrder.id,
            provider: "midtrans",
            payment_plan: paymentChoice,
          }),
        });
        setActiveQris({ payment, orderNumber: createdOrder.order_number });
      }

      setConfirmed({ booking, order: createdOrder });
      setPreorderCart([]);
      await loadBranchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat reservasi");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#FDFCF6] text-[#1F3A2B]">
      <header className="bg-[#5D9668] px-4 py-3.5 text-white shadow-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <Link href="/" className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#477A52]">
              <Coffee className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-display truncate text-sm font-extrabold sm:text-base">
                Pendopo Coffee Purwakarta
              </p>
              <p className="truncate text-[11px] text-[#E5F3E7]">
                Reservasi Meja &amp; Pre-Order Menu
              </p>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/30"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Kembali ke Beranda</span>
            <span className="sm:hidden">Beranda</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
        {/* Top 2-Mode Switcher: Buat Reservasi vs Peta Meja Reservasi Saya */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex w-full rounded-2xl border border-[#B8DABF] bg-white p-1 shadow-2xs sm:w-auto">
            <button
              type="button"
              onClick={() => setPageMode("reserve")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-extrabold transition sm:flex-none sm:px-4 ${
                pageMode === "reserve"
                  ? "bg-[#5D9668] text-white shadow-xs"
                  : "text-[#5C7265] hover:text-[#1F3A2B]"
              }`}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Buat Reservasi Baru</span>
            </button>
            <button
              type="button"
              onClick={() => setPageMode("map")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-extrabold transition sm:flex-none sm:px-4 ${
                pageMode === "map"
                  ? "bg-[#EE6C4D] text-white shadow-xs"
                  : "text-[#5C7265] hover:text-[#1F3A2B]"
              }`}
            >
              <Navigation className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Peta Meja Reservasi Saya</span>
            </button>
          </div>
          {pageMode === "reserve" && (
            <p className="text-xs font-medium text-[#5C7265]">
              Sudah punya kode booking? Klik <strong>Peta Meja Reservasi Saya</strong> untuk lihat denah lokasi meja Anda.
            </p>
          )}
        </div>

        {/* ==================== MODE 2: PETA MEJA RESERVASI SAYA ==================== */}
        {pageMode === "map" ? (
          <div className="space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchBookingMap(lookupCode);
              }}
              className="rounded-3xl border-2 border-[#B8DABF] bg-white p-5 shadow-xs sm:p-6"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5F3E7] px-3 py-1 text-[11px] font-extrabold text-[#477A52]">
                  <MapPin className="h-3.5 w-3.5" />
                  Panduan Lokasi Meja Saat Tiba di Kafe
                </span>
              </div>
              <h1 className="font-display mt-2 text-2xl font-extrabold text-[#1F3A2B] sm:text-3xl">
                Temukan Nomor &amp; Posisi Meja Reservasi Anda
              </h1>
              <p className="mt-1 text-xs text-[#5C7265] sm:text-sm">
                Masukkan kode reservasi Anda untuk melihat peta denah ruangan beserta penanda <strong>MEJA ANDA</strong> dari Pintu Masuk.
              </p>

              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D9668]" />
                  <input
                    type="text"
                    required
                    value={lookupCode}
                    onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
                    placeholder="Masukkan Kode Booking (contoh: BK-PWK-2041)"
                    className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] py-3 pl-10 pr-4 font-mono text-sm font-extrabold uppercase text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#EE6C4D] px-6 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#DC5A3B] disabled:opacity-60"
                >
                  <Navigation className="h-4 w-4" />
                  {lookupLoading ? "Mencari Denah..." : "Tampilkan Peta Meja"}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-[#5C7265]">
                <span>Contoh kode aktif demo:</span>
                {["BK-PWK-2041", "BK-PWK-2042", "BK-PWK-2043"].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => {
                      setLookupCode(sample);
                      fetchBookingMap(sample);
                    }}
                    className="rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-1 font-mono font-bold text-[#1F3A2B] hover:border-[#5D9668] hover:bg-[#E5F3E7]"
                  >
                    {sample}
                  </button>
                ))}
              </div>

              {lookupError && (
                <div className="mt-4 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] px-4 py-3 text-xs font-bold text-[#DC2626]">
                  {lookupError}
                </div>
              )}
            </form>

            {lookupResult && (
              <div className="space-y-5">
                {/* Guest Wayfinding Ticket Card */}
                <div className="rounded-3xl border-2 border-[#EE6C4D]/50 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE7DD] pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#FEF5D4] px-3 py-0.5 font-mono text-xs font-extrabold text-[#92400E]">
                          {lookupResult.booking_code}
                        </span>
                        <span className="rounded-full bg-[#E5F3E7] px-3 py-0.5 text-[11px] font-extrabold uppercase text-[#2F855A]">
                          {lookupResult.status === "checked_in"
                            ? "Sudah Check-In"
                            : lookupResult.status === "confirmed"
                            ? "Terkonfirmasi"
                            : lookupResult.status === "pending_payment"
                            ? "Menunggu DP"
                            : lookupResult.status}
                        </span>
                      </div>
                      <h2 className="font-display mt-2 text-2xl font-extrabold text-[#1F3A2B] sm:text-3xl">
                        Meja Anda: {lookupResult.table_label}{" "}
                        <span className="text-[#EE6C4D]">({lookupResult.table_code})</span>
                      </h2>
                      <p className="mt-1 text-xs font-semibold text-[#5C7265] sm:text-sm">
                        Atas nama <strong>{lookupResult.customer_name}</strong> •{" "}
                        {lookupResult.guest_count} Tamu • {lookupResult.branch_name}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => copyReservationMapLink(lookupResult.booking_code)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]"
                    >
                      <Copy className="h-3.5 w-3.5 text-[#477A52]" />
                      {copiedMapLink ? "Link Peta Tersalin!" : "Salin Link Peta"}
                    </button>
                  </div>

                  {/* Quick Wayfinding Info Pills */}
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5 text-xs">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C7265]">
                        Zona / Lantai
                      </p>
                      <p className="mt-1 font-extrabold text-[#1F3A2B]">
                        {lookupResult.floor}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5 text-xs">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C7265]">
                        Jadwal Reservasi
                      </p>
                      <p className="tabular-nums mt-1 font-extrabold text-[#1F3A2B]">
                        {formatTimeWib(lookupResult.start_time)} –{" "}
                        {formatTimeWib(lookupResult.end_time)}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5 text-xs">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C7265]">
                        Petunjuk Arah
                      </p>
                      <p className="mt-1 font-bold text-[#477A52]">
                        Dari Pintu Masuk menuju zona {lookupResult.floor}, cari penanda MEJA ANDA ({lookupResult.table_code}).
                      </p>
                    </div>
                  </div>

                  {/* Interactive Guest Floor Plan Map */}
                  <div className="mt-5">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <p className="font-extrabold text-[#1F3A2B]">
                        Denah Lokasi — {lookupResult.floor}
                      </p>
                      <span className="text-[11px] font-semibold text-[#5C7265]">
                        Geser peta ke kanan/kiri di HP untuk melihat seluruh ruangan
                      </span>
                    </div>
                    <FloorPlanCanvas
                      tables={lookupResult.tables}
                      landmarks={lookupResult.landmarks}
                      floorName={lookupResult.floor}
                      editable={false}
                      zoom={0.85}
                      guestHighlightTableId={lookupResult.table_id}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : confirmed ? (
          <div className="mx-auto max-w-4xl space-y-6">
            <div className="rounded-3xl border-2 border-[#B8DABF] bg-white p-6 text-center shadow-lg sm:p-8">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#E5F3E7] text-[#2F855A]">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <span className="mt-4 inline-block rounded-full bg-[#FEF5D4] px-3 py-1 text-xs font-extrabold text-[#B45309]">
                Meja Ditahan 10 Menit Selama Pembayaran
              </span>
              <h1 className="font-display mt-2 text-3xl font-extrabold">
                {confirmed.booking.booking_code}
              </h1>
              <p className="mt-2 text-sm text-[#5C7265]">
                Atas nama <strong>{confirmed.booking.customer_name}</strong> untuk{" "}
                <strong>{confirmed.booking.guest_count} orang</strong> di{" "}
                <strong>{confirmed.booking.table_label}</strong> ({activeBranch?.name}).
              </p>
              <div className="mx-auto mt-5 max-w-md space-y-2 rounded-2xl bg-[#E5F3E7]/60 p-4 text-left text-xs">
                <div className="flex justify-between">
                  <span className="text-[#5C7265]">DP / Pembayaran</span>
                  <span className="tabular-nums font-extrabold text-[#1F3A2B]">
                    {formatRp(confirmed.booking.dp_amount)}
                  </span>
                </div>
                {confirmed.booking.preorder_summary ? (
                  <div className="flex justify-between gap-4">
                    <span className="text-[#5C7265]">Pre-Order Menu</span>
                    <span className="text-right font-bold">
                      {confirmed.booking.preorder_summary}
                    </span>
                  </div>
                ) : (
                  <div className="flex justify-between gap-4">
                    <span className="text-[#5C7265]">Pilihan Menu</span>
                    <span className="font-bold text-[#477A52]">
                      Pesan di Tempat (via QR Meja)
                    </span>
                  </div>
                )}
                {confirmed.order && (
                  <div className="flex justify-between border-t border-[#B8DABF] pt-2">
                    <span className="text-[#5C7265]">Nomor Pre-Order Dapur</span>
                    <span className="font-extrabold text-[#EE6C4D]">
                      {confirmed.order.order_number}
                    </span>
                  </div>
                )}
              </div>

              {/* Embedded Interactive Table Map Right on Confirmation Screen */}
              {(() => {
                const bookedTable = tables.find(
                  (t) => t.id === confirmed.booking.table_id
                );
                if (!bookedTable) return null;
                return (
                  <div className="mt-6 text-left">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-display text-base font-extrabold text-[#1F3A2B]">
                          Peta Lokasi Meja Anda: {bookedTable.label} ({bookedTable.code})
                        </h2>
                        <p className="text-xs text-[#5C7265]">
                          Zona <strong>{bookedTable.floor}</strong> — simpan link peta ini agar mudah menemukan meja saat tiba di kafe.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyReservationMapLink(confirmed.booking.booking_code)
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3 py-1.5 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]"
                      >
                        <Copy className="h-3.5 w-3.5 text-[#477A52]" />
                        {copiedMapLink ? "Link Peta Tersalin!" : "Salin Link Peta Meja"}
                      </button>
                    </div>
                    <FloorPlanCanvas
                      tables={tables}
                      landmarks={landmarks}
                      floorName={bookedTable.floor}
                      editable={false}
                      zoom={0.85}
                      guestHighlightTableId={bookedTable.id}
                    />
                  </div>
                );
              })()}

              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link
                  href="/"
                  className="rounded-xl bg-[#5D9668] px-5 py-2.5 text-xs font-bold text-white"
                >
                  Kembali ke Beranda
                </Link>
                <button
                  onClick={() => setConfirmed(null)}
                  className="rounded-xl border border-[#DCE7DD] px-5 py-2.5 text-xs font-bold"
                >
                  Buat Booking Lain
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* LEFT COLUMN: 1. Choose Table + 2. Optional Interactive Pre-Order Menu Picker */}
            <section className="min-w-0 space-y-8 lg:col-span-7">
              {/* Step 1: Branch & Table Grid */}
              <div>
                <span className="inline-block rounded-full bg-[#E5F3E7] px-3 py-1 text-[11px] font-extrabold text-[#477A52]">
                  Langkah 1 • Pilih Lokasi &amp; Meja
                </span>
                <h1 className="font-display mt-2 text-2xl font-extrabold sm:text-3xl">
                  Pilih Meja Favoritmu
                </h1>
                <p className="mt-1 text-sm text-[#5C7265]">
                  {branches.length > 1
                    ? "Pilih cabang dan meja yang sesuai kapasitas rombonganmu."
                    : `Pilih meja di ${activeBranch?.name || "Pendopo Coffee"} yang sesuai kapasitas rombonganmu.`}
                </p>

                {branches.length > 1 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {branches.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedSlug(b.slug)}
                        className={`rounded-full border-2 px-4 py-2 text-xs font-bold transition ${
                          selectedSlug === b.slug
                            ? "border-[#5D9668] bg-[#5D9668] text-white"
                            : "border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B] hover:border-[#5D9668]"
                        }`}
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {tables.map((t) => {
                    const selected = selectedTableId === t.id;
                    const tooSmall = t.capacity < guestCount;
                    const unavailable = t.status === "occupied" || tooSmall;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={unavailable}
                        onClick={() => setSelectedTableId(t.id)}
                        className={`rounded-2xl border-2 p-4 text-left transition ${
                          selected
                            ? "border-[#EE6C4D] bg-[#FEF5D4] text-[#1F3A2B] shadow-md ring-2 ring-[#EE6C4D]/30"
                            : unavailable
                            ? "cursor-not-allowed border-[#DCE7DD] bg-[#FCE4E4]/40 opacity-50"
                            : "border-[#B8DABF] bg-[#E5F3E7]/50 hover:bg-[#E5F3E7]"
                        }`}
                      >
                        <p className="font-display text-base font-extrabold">{t.label}</p>
                        <p className="mt-1 inline-flex items-center gap-1 text-xs text-[#5C7265]">
                          <Users className="h-3.5 w-3.5 text-[#5D9668]" />
                          Maks {t.capacity} org
                        </p>
                        <p
                          className={`mt-2 text-[10px] font-extrabold uppercase ${
                            selected
                              ? "text-[#EE6C4D]"
                              : unavailable
                              ? "text-[#DC2626]"
                              : "text-[#2F855A]"
                          }`}
                        >
                          {tooSmall
                            ? "Kapasitas Kurang"
                            : t.status === "occupied"
                            ? "Sedang Terisi"
                            : selected
                            ? "Dipilih ✓"
                            : "Tersedia"}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: 2-Mode Choice — Pesan di Tempat vs Pre-Order Menu Sekarang */}
              <div className="min-w-0 rounded-3xl border-2 border-[#B8DABF] bg-white p-4 shadow-2xs sm:p-5">
                <span className="inline-block rounded-full bg-[#FEF5D4] px-3 py-1 text-[11px] font-extrabold text-[#92400E]">
                  Langkah 2 • Pilihan Pemesanan Menu
                </span>
                <h2 className="font-display mt-2 text-xl font-extrabold">
                  Mau Pesan Menu Sekarang atau Nanti di Tempat?
                </h2>

                {guestCount >= 6 && (
                  <p className="mt-2 rounded-xl bg-[#FEF5D4] px-3 py-2 text-xs font-bold text-[#92400E]">
                    💡 Untuk rombongan {guestCount} orang, kami sangat merekomendasikan{" "}
                    <strong>Pre-Order Menu Sekarang</strong> agar hidangan langsung siap tanpa menunggu lama!
                  </p>
                )}

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setOrderOption("at_venue")}
                    className={`rounded-2xl border-2 p-4 text-left transition ${
                      orderOption === "at_venue"
                        ? "border-[#5D9668] bg-[#E5F3E7]"
                        : "border-[#DCE7DD] bg-[#FDFCF6] hover:border-[#5D9668]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-extrabold">
                        Pesan Menu di Tempat
                      </span>
                      <QrCode className="h-4 w-4 text-[#5D9668]" />
                    </div>
                    <p className="mt-1 text-[11px] text-[#5C7265]">
                      {bookingFeeAmount > 0
                        ? `Kunci meja dulu (Booking Fee ${formatRp(bookingFeeAmount)}${
                            bookingFeeMode === "deposit"
                              ? " sebagai saldo deposit pemotong tagihan"
                              : " biaya reservasi meja"
                          }), lalu pesan menu via QR saat tiba.`
                        : "Kunci meja gratis tanpa DP, lalu pesan menu via QR saat tiba di kafe."}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOrderOption("preorder")}
                    className={`rounded-2xl border-2 p-4 text-left transition ${
                      orderOption === "preorder"
                        ? "border-[#EE6C4D] bg-[#FEF5D4]"
                        : "border-[#DCE7DD] bg-[#FDFCF6] hover:border-[#EE6C4D]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-extrabold">
                        Pre-Order Menu Sekarang
                      </span>
                      <UtensilsCrossed className="h-4 w-4 text-[#EE6C4D]" />
                    </div>
                    <p className="mt-1 text-[11px] text-[#5C7265]">
                      Pilih langsung dari menu Pendopo. Total = Booking Fee {formatRp(bookingFeeAmount)} + pesanan menu (bisa Lunas 100% atau DP 50% menu).
                    </p>
                  </button>
                </div>

                {/* Interactive Menu Catalog Picker when Pre-Order is selected */}
                {orderOption === "preorder" && (
                  <div className="mt-5 border-t border-[#DCE7DD] pt-4">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D9668]" />
                      <input
                        type="text"
                        placeholder="Cari Sate Maranggi, Kopi Susu Warga, Matcha, Pasta..."
                        value={menuSearch}
                        onChange={(e) => setMenuSearch(e.target.value)}
                        className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] py-2.5 pl-9 pr-3 text-xs font-medium focus:border-[#5D9668] focus:outline-none"
                      />
                    </div>

                    <div className="mt-2.5 flex w-full max-w-full gap-1.5 overflow-x-auto pb-1">
                      {menuCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setSelectedMenuCat(cat);
                            setMenuSearch("");
                          }}
                          className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                            selectedMenuCat === cat && !menuSearch
                              ? "border-[#5D9668] bg-[#5D9668] text-white"
                              : "border-[#B8DABF] bg-white text-[#477A52]"
                          }`}
                        >
                          {cat === "Favorit" ? "⭐ Favorit" : cat}
                        </button>
                      ))}
                    </div>

                    <div className="mt-3 grid max-h-80 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                      {filteredMenu.map((item) => {
                        const qty =
                          preorderCart.find((c) => c.menu.id === item.id)
                            ?.quantity || 0;
                        return (
                          <div
                            key={item.id}
                            className={`flex min-w-0 items-center gap-2.5 rounded-xl border p-2.5 text-xs transition ${
                              qty > 0
                                ? "border-[#EE6C4D] bg-[#FEF5D4]/60"
                                : "border-[#DCE7DD] bg-[#FDFCF6]"
                            }`}
                          >
                            <img
                              src={item.image_url}
                              alt={item.name}
                              className="h-12 w-12 shrink-0 rounded-lg object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-extrabold text-[#1F3A2B]">
                                {item.name}
                              </p>
                              <p className="tabular-nums text-[11px] font-bold text-[#EE6C4D]">
                                {formatRp(item.price)}
                              </p>
                            </div>
                            {qty === 0 ? (
                              <button
                                type="button"
                                onClick={() => stepPreorder(item, 1)}
                                className="shrink-0 whitespace-nowrap rounded-lg bg-[#5D9668] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#477A52]"
                              >
                                + Pilih
                              </button>
                            ) : (
                              <div className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#5D9668] bg-white p-0.5">
                                <button
                                  type="button"
                                  aria-label="Kurangi jumlah"
                                  onClick={() => stepPreorder(item, -1)}
                                  className="flex h-8 w-8 items-center justify-center rounded-md bg-[#E5F3E7] text-[#1F3A2B]"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="tabular-nums min-w-[1.5rem] text-center text-xs font-extrabold">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Tambah jumlah"
                                  onClick={() => stepPreorder(item, 1)}
                                  className="flex h-8 w-8 items-center justify-center rounded-md bg-[#EE6C4D] text-white"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* RIGHT COLUMN: Sticky Reservation Summary & Checkout Form */}
            <form
              onSubmit={handleSubmit}
              className="h-fit min-w-0 rounded-3xl border-2 border-[#B8DABF] bg-white p-4 shadow-sm sm:p-6 lg:sticky lg:top-6 lg:col-span-5"
            >
              <h2 className="font-display text-xl font-extrabold">
                Detail Reservasi
              </h2>

              <div className="mt-4 space-y-3.5 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block min-w-0 font-bold">
                    Tanggal
                    <div className="mt-1 flex min-w-0 items-center gap-1.5 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-[#5D9668]" />
                      <input
                        required
                        type="date"
                        value={dateStr}
                        onChange={(e) => setDateStr(e.target.value)}
                        className="w-full min-w-0 bg-transparent font-bold focus:outline-none"
                      />
                    </div>
                  </label>
                  <label className="block min-w-0 font-bold">
                    Jam Kedatangan
                    <div className="mt-1 flex min-w-0 items-center gap-1.5 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[#5D9668]" />
                      <select
                        value={timeStr}
                        onChange={(e) => setTimeStr(e.target.value)}
                        className="w-full min-w-0 bg-transparent font-bold focus:outline-none"
                      >
                        <option value="11:00">11:00 WIB</option>
                        <option value="14:00">14:00 WIB</option>
                        <option value="16:00">16:00 WIB (Golden Hour)</option>
                        <option value="18:30">18:30 WIB</option>
                        <option value="20:00">20:00 WIB</option>
                      </select>
                    </div>
                  </label>
                </div>

                <label className="block font-bold">
                  Jumlah Tamu
                  <select
                    value={guestCount}
                    onChange={(e) => setGuestCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-bold"
                  >
                    {[1, 2, 3, 4, 6, 8, 10].map((n) => (
                      <option key={n} value={n}>
                        {n} Orang
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block font-bold">
                  Nama Lengkap
                  <input
                    required
                    type="text"
                    placeholder="Nama pemesan"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                  />
                </label>

                <label className="block font-bold">
                  Nomor WhatsApp
                  <input
                    required
                    type="tel"
                    placeholder="0812-xxxx-xxxx"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                  />
                </label>

                <label className="block font-bold">
                  Catatan Tambahan (Opsional)
                  <input
                    type="text"
                    placeholder="Kursi dekat taman, baby chair, alergi..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                  />
                </label>
              </div>

              {/* Pre-Order Cart Summary inside Right Panel */}
              {orderOption === "preorder" && (
                <div className="mt-4 rounded-2xl border border-[#F5DF98] bg-[#FEF5D4]/60 p-3.5 text-xs">
                  <div className="flex items-center justify-between font-extrabold">
                    <span className="inline-flex items-center gap-1 text-[#92400E]">
                      <Sparkles className="h-3.5 w-3.5" />
                      Ringkasan Pre-Order ({preorderItemCount} item)
                    </span>
                    <span className="tabular-nums text-[#1F3A2B]">
                      {formatRp(preorderGrandTotal)}
                    </span>
                  </div>

                  {preorderCart.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-[#92400E]">
                      Pilih menu dari katalog di sebelah kiri.
                    </p>
                  ) : (
                    <>
                      <ul className="mt-2.5 max-h-56 space-y-2 overflow-y-auto pr-0.5 text-[11px]">
                        {preorderCart.map((c) => (
                          <li
                            key={c.menu.id}
                            className="rounded-xl border border-[#F5DF98] bg-white/90 p-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#1F3A2B]">
                                {c.quantity}× {c.menu.name}
                              </span>
                              <span className="tabular-nums font-extrabold text-[#1F3A2B]">
                                {formatRp(c.menu.price * c.quantity)}
                              </span>
                            </div>
                            <input
                              type="text"
                              placeholder="Catatan menu (mis. less sugar, tidak pedas, es sedikit...)"
                              value={c.note}
                              onChange={(e) =>
                                updatePreorderNote(c.menu.id, e.target.value)
                              }
                              className="mt-1.5 w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-1.5 text-[11px] text-[#1F3A2B] placeholder:text-[#8A9B90] focus:border-[#5D9668] focus:outline-none"
                            />
                          </li>
                        ))}
                      </ul>

                      <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-[#F5DF98] pt-2.5">
                        <button
                          type="button"
                          onClick={() => setPaymentChoice("full")}
                          className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                            paymentChoice === "full"
                              ? "bg-[#5D9668] text-white"
                              : "bg-white text-[#5C7265]"
                          }`}
                        >
                          Bayar Lunas 100%
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentChoice("dp50")}
                          className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                            paymentChoice === "dp50"
                              ? "bg-[#5D9668] text-white"
                              : "bg-white text-[#5C7265]"
                          }`}
                        >
                          DP 50% Menu + Fee
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Transparent Line-by-Line Payment Breakdown (Booking Fee + Pre-Order Menu + Tax) */}
              <div className="mt-4 space-y-2 rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#5C7265]">
                    Booking Fee Meja{" "}
                    <span className="ml-1 rounded bg-[#E5F3E7] px-1.5 py-0.5 text-[10px] font-bold text-[#477A52]">
                      {bookingFeeMode === "deposit" ? "Saldo Deposit" : "Biaya Meja"}
                    </span>
                  </span>
                  <span className="tabular-nums font-bold text-[#1F3A2B]">
                    {bookingFeeAmount === 0 ? "Gratis" : formatRp(bookingFeeAmount)}
                  </span>
                </div>

                {orderOption === "preorder" && preorderCart.length > 0 && (
                  <>
                    <div className="flex items-center justify-between gap-2 text-[#5C7265]">
                      <span>Subtotal Menu ({preorderItemCount} item)</span>
                      <span className="tabular-nums font-semibold text-[#1F3A2B]">
                        {formatRp(preorderSubtotal)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C7265]">
                      <span>Service Charge ({(svcBps / 100).toFixed(0)}%)</span>
                      <span className="tabular-nums">
                        {estService === 0 ? "Ditanggung Kafe" : formatRp(estService)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C7265]">
                      <span>PBJT ({(pbjtBps / 100).toFixed(0)}%)</span>
                      <span className="tabular-nums">
                        {estPbjt === 0 ? "Ditanggung Kafe" : formatRp(estPbjt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-dashed border-[#DCE7DD] pt-2 text-[11px] font-semibold text-[#5C7265]">
                      <span>Total Reservasi + Menu</span>
                      <span className="tabular-nums font-bold text-[#1F3A2B]">
                        {formatRp(totalCombinedOrder)}
                      </span>
                    </div>
                  </>
                )}

                <div className="flex items-center justify-between gap-2 border-t border-[#DCE7DD] pt-2.5 text-sm font-extrabold text-[#1F3A2B]">
                  <span>Dibayar Sekarang</span>
                  <span className="tabular-nums text-[#EE6C4D]">
                    {formatRp(payableNow)}
                  </span>
                </div>

                {remainingMenuAtCashier > 0 && (
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#92400E]">
                    <span>Sisa 50% Menu (Bayar di Kasir)</span>
                    <span className="tabular-nums font-bold">
                      {formatRp(remainingMenuAtCashier)}
                    </span>
                  </div>
                )}

                {bookingFeeAmount > 0 && (
                  <p className="pt-0.5 text-[10px] leading-relaxed text-[#5C7265]">
                    {bookingFeeMode === "deposit"
                      ? `Booking Fee ${formatRp(bookingFeeAmount)} tercatat sebagai saldo deposit meja yang memotong tagihan pesanan di kafe saat check-in.`
                      : `Booking Fee ${formatRp(bookingFeeAmount)} merupakan biaya reservasi meja terpisah dari harga makanan/minuman.`}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-start gap-2 rounded-xl bg-[#E5F3E7] p-3 text-[11px] font-medium text-[#1F3A2B]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#477A52]" />
                <span>
                  {activeBranch?.dp_refund_policy ||
                    "DP dikembalikan 100% jika batal minimal 3 jam sebelum jadwal kedatangan."}
                </span>
              </div>

              {error && (
                <p className="mt-3 text-xs font-bold text-[#DC2626]">{error}</p>
              )}

              <button
                disabled={submitting || !selectedTableId}
                type="submit"
                className="mt-5 w-full rounded-xl bg-[#EE6C4D] py-3.5 text-sm font-extrabold text-white shadow-xs transition hover:bg-[#DC5A3B] disabled:opacity-50"
              >
                {submitting
                  ? "Memproses Reservasi..."
                  : orderOption === "preorder"
                  ? `Booking & Bayar QRIS (${formatRp(payableNow)})`
                  : bookingFeeAmount > 0
                  ? `Konfirmasi Booking Meja (Fee ${formatRp(payableNow)})`
                  : "Konfirmasi Booking Meja (Gratis)"}
              </button>
            </form>
          </div>
        )}
      </main>

      {activeQris && (
        <QrisModal
          payment={activeQris.payment}
          orderNumber={activeQris.orderNumber}
          onClose={() => setActiveQris(null)}
          onPaid={() => loadBranchData()}
        />
      )}
    </div>
  );
}

export default function PublicBookingPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FDFCF6]" />}>
      <PublicBookingContent />
    </Suspense>
  );
}
