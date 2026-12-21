"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ChefHat,
  Clock,
  Coffee,
  DoorOpen,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  LogOut,
  Map as MapIcon,
  MapPin,
  Minus,
  Monitor,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Split,
  Star,
  Tag,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  apiFetch,
  authFetch,
  BRANCH_KEMANG_ID,
  DEFAULT_CAFE_SLUG,
  formatRp,
  getWsBase,
} from "@/lib/api";
import type {
  Branch,
  BranchFloorLayoutResponse,
  CafeTable,
  FloorLandmark,
  Order,
  Payment,
  PublicMenuItem,
  ReceiptConfig,
  SettleTableSessionResponse,
  Shift,
  TableActiveBillResponse,
  TableLiveSummary,
  TableSession,
} from "@/lib/types";
import { QrisModal } from "@/components/QrisModal";
import { StaffGuard } from "@/components/StaffGuard";
import { DeviceGate } from "@/components/DeviceGate";
import {
  DEFAULT_RECEIPT_CONFIG,
  printThermalReceiptDirect,
  ThermalReceiptModal,
  type ThermalReceiptData,
} from "@/components/ThermalReceipt";
import { FloorPlanCanvas } from "@/components/FloorPlanCanvas";
import { CafeBrandLogo } from "@/components/CafeBrandLogo";
import { useCafeBrand } from "@/lib/brand";

interface PosCartItem {
  menu: PublicMenuItem;
  quantity: number;
  note: string;
}

export default function CashierPosPage() {
  return (
    <DeviceGate requiredScope="pos" areaLabel="Kasir (POS)">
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
    </DeviceGate>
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
  const brand = useCafeBrand();
  const [menuItems, setMenuItems] = useState<PublicMenuItem[]>([]);
  const [branchInfo, setBranchInfo] = useState<Branch | null>(null);
  const [categories, setCategories] = useState<string[]>(["Semua"]);
  const [selectedCategory, setSelectedCategory] = useState("Semua");
  const [compactGrid, setCompactGrid] = useState<boolean>(true);
  const [bestSellerOnly, setBestSellerOnly] = useState<boolean>(false);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [landmarks, setLandmarks] = useState<FloorLandmark[]>([]);
  const [liveSummaries, setLiveSummaries] = useState<TableLiveSummary[]>([]);
  const [floorNames, setFloorNames] = useState<string[]>([]);
  const [pickerFloor, setPickerFloor] = useState<string>("Area Joglo Utama & Indoor");
  const [pickerView, setPickerView] = useState<"map" | "grid">(() =>
    typeof window !== "undefined" && window.innerWidth < 768 ? "grid" : "map"
  );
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

  // Payment Confirmation Modal (new cart order)
  const [confirmPayMode, setConfirmPayMode] = useState<"cash" | "qris" | null>(null);
  const [cashTendered, setCashTendered] = useState<number>(0);
  const [applyDpInDirectPay, setApplyDpInDirectPay] = useState<boolean>(true);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState<boolean>(true);

  // Open Bill / Active Table Session state
  const [tableBill, setTableBill] = useState<TableActiveBillResponse | null>(null);
  const [loadingBill, setLoadingBill] = useState<boolean>(false);
  const [rightPanelTab, setRightPanelTab] = useState<"cart" | "bill">("cart");
  const [mobileCartOpen, setMobileCartOpen] = useState<boolean>(false);
  const [showPromoInput, setShowPromoInput] = useState<boolean>(false);
  const [settleBillMode, setSettleBillMode] = useState<"cash" | "qris" | null>(null);
  const [settleCashTendered, setSettleCashTendered] = useState<number>(0);
  const [postSettleTableMode, setPostSettleTableMode] = useState<
    "available" | "cleaning" | "keep_occupied"
  >("cleaning");
  const [confirmForceClose, setConfirmForceClose] = useState<boolean>(false);
  const [managerPinInput, setManagerPinInput] = useState<string>("");
  const [forceCloseReason, setForceCloseReason] = useState<string>("");
  const [forceCloseMarkCleaning, setForceCloseMarkCleaning] = useState<boolean>(true);
  const [forceCloseError, setForceCloseError] = useState<string | null>(null);

  // Dynamic QRIS & Thermal 58mm Receipt states
  const [activeQris, setActiveQris] = useState<{
    payment: Payment;
    order: Order;
    isCombinedSettle?: boolean;
    sessionIdToClose?: string | null;
    markCleaningOnClose?: boolean;
  } | null>(null);
  const [receiptConfig, setReceiptConfig] = useState<ReceiptConfig>(
    DEFAULT_RECEIPT_CONFIG
  );
  const [receiptData, setReceiptData] = useState<ThermalReceiptData | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ThermalReceiptData | null>(null);

  const [closeShiftModal, setCloseShiftModal] = useState(false);
  const [actualCashInput, setActualCashInput] = useState("2845000");

  const loadPosData = useCallback(async () => {
    try {
      const [menuRes, layoutRes, shiftRes, rcptRes] = await Promise.all([
        apiFetch<{ branch?: Branch; categories: string[]; items: PublicMenuItem[] }>(
          `/public/${DEFAULT_CAFE_SLUG}/purwakarta/menu`
        ),
        authFetch<BranchFloorLayoutResponse>(`/branches/${BRANCH_KEMANG_ID}/floor-layout`),
        authFetch<Shift | null>(`/branches/${BRANCH_KEMANG_ID}/shifts/current`),
        apiFetch<ReceiptConfig>(`/public/${DEFAULT_CAFE_SLUG}/receipt-config`).catch(
          () => DEFAULT_RECEIPT_CONFIG
        ),
      ]);
      if (menuRes.branch) setBranchInfo(menuRes.branch);
      setReceiptConfig(rcptRes);
      setCategories(["Semua", ...menuRes.categories]);
      setMenuItems(menuRes.items);
      setTables(layoutRes.tables);
      setLandmarks(layoutRes.landmarks);
      setLiveSummaries(layoutRes.live_summaries || []);
      setFloorNames(layoutRes.floors);
      if (layoutRes.floors.length > 0) {
        setPickerFloor((prev) =>
          layoutRes.floors.includes(prev) ? prev : layoutRes.floors[0]
        );
      }
      setShift(shiftRes);
      if (shiftRes) setActualCashInput(String(shiftRes.expected_cash));
    } catch {
      // ignore
    }
  }, []);

  const loadTableBill = useCallback(async (tableId: string, autoSwitchTab = false) => {
    if (!tableId) {
      setTableBill(null);
      setRightPanelTab("cart");
      return;
    }
    setLoadingBill(true);
    try {
      const bill = await authFetch<TableActiveBillResponse>(
        `/branches/${BRANCH_KEMANG_ID}/tables/${tableId}/active-bill`
      );
      setTableBill(bill);
      if (autoSwitchTab) {
        if (bill.active_session && bill.orders.length > 0) {
          setRightPanelTab("bill");
        } else {
          setRightPanelTab("cart");
        }
      } else if (!bill.active_session) {
        setRightPanelTab("cart");
      }
    } catch {
      setTableBill(null);
    } finally {
      setLoadingBill(false);
    }
  }, []);

  useEffect(() => {
    if (mode === "takeaway" || !selectedTableId) {
      setTableBill(null);
      setRightPanelTab("cart");
      return;
    }
    loadTableBill(selectedTableId, cart.length === 0);
  }, [mode, selectedTableId, loadTableBill]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadPosData();
    const ws = new WebSocket(`${getWsBase()}/ws/branches/${BRANCH_KEMANG_ID}`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.event === "waiter_called") {
          setToast(`🔔 Panggilan Meja: ${msg.data.table_label} — ${msg.data.message}`);
        }
        loadPosData();
        if (selectedTableId) {
          loadTableBill(selectedTableId);
        }
      } catch {
        // ignore
      }
    };
    return () => ws.close();
  }, [loadPosData, loadTableBill, selectedTableId]);

  const selectedTable = tables.find((t) => t.id === selectedTableId) || null;
  const needsTable = mode !== "takeaway";

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { Semua: menuItems.length };
    for (const item of menuItems) {
      map[item.category] = (map[item.category] || 0) + 1;
    }
    return map;
  }, [menuItems]);

  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      const catOk = selectedCategory === "Semua" || item.category === selectedCategory;
      const favOk = !bestSellerOnly || item.is_best_seller;
      const q = search.trim().toLowerCase();
      return catOk && favOk && (!q || item.name.toLowerCase().includes(q));
    });
  }, [menuItems, selectedCategory, bestSellerOnly, search]);

  function addOrStep(menu: PublicMenuItem, delta: number) {
    if (!menu.is_available && delta > 0) return;
    // Guard: force cashier to pick a table BEFORE adding items in Dine-In / Booking mode
    if (delta > 0 && needsTable && !selectedTable) {
      setTablePickerOpen(true);
      setToast("⚠️ Pilih meja terlebih dahulu sebelum memilih menu!");
      return;
    }
    if (delta > 0) {
      setRightPanelTab("cart");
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
  const svcBps = branchInfo?.service_charge_bps ?? 500;
  const pbjtBps = branchInfo?.pbjt_rate_bps ?? 1000;
  const svcByCafe = branchInfo?.service_borne_by === "cafe";
  const pbjtByCafe = branchInfo?.pbjt_borne_by === "cafe";
  const serviceCharge =
    mode === "takeaway" || svcByCafe ? 0 : Math.floor((net * svcBps) / 10000);
  const pbjtTax = pbjtByCafe
    ? 0
    : Math.floor(((net + serviceCharge) * pbjtBps) / 10000);
  const grandTotal = net + serviceCharge + pbjtTax;

  // Auto-detect any unchecked-in Reservation on this table & exact server-computed deductible DP credit!
  // Respects Branch setting: "table_fee" (Biaya Meja Murni -> Rp0 credit) vs "deposit" (Saldo Deposit -> booking_fee_amount)
  const pendingBooking =
    needsTable &&
    tableBill?.active_booking &&
    tableBill.active_booking.status !== "checked_in"
      ? tableBill.active_booking
      : null;
  const pendingBookingEligibleDp = pendingBooking
    ? typeof tableBill?.pending_booking_dp_credit === "number"
      ? tableBill.pending_booking_dp_credit
      : pendingBooking.booking_fee_mode === "table_fee"
      ? 0
      : pendingBooking.preorder_summary
      ? Math.min(pendingBooking.booking_fee_amount ?? 0, pendingBooking.dp_amount)
      : pendingBooking.dp_amount
    : 0;
  const availableDpCredit = needsTable
    ? tableBill?.dp_credit && tableBill.dp_credit > 0
      ? tableBill.dp_credit
      : pendingBookingEligibleDp
    : 0;
  const appliedDpPreview =
    applyDpInDirectPay && availableDpCredit > 0
      ? Math.min(availableDpCredit, grandTotal)
      : 0;
  const netDirectPayable = Math.max(0, grandTotal - appliedDpPreview);

  async function handleQuickCheckInBooking(bookingId: string) {
    setBusy(true);
    try {
      const res = await authFetch<{ table_session: { session_pin: string; table_label: string; dp_credit?: number } }>(
        `/bookings/${bookingId}/check-in`,
        { method: "POST" }
      );
      setToast(
        `✅ Check-In ${res.table_session.table_label} berhasil! PIN ${res.table_session.session_pin}${
          res.table_session.dp_credit
            ? ` • Kredit DP ${formatRp(res.table_session.dp_credit)} aktif memotong tagihan!`
            : ""
        }`
      );
      await loadPosData();
      if (selectedTableId) {
        await loadTableBill(selectedTableId);
      }
    } catch (e) {
      setToast(`❌ ${e instanceof Error ? e.message : "Gagal check-in reservasi"}`);
    } finally {
      setBusy(false);
    }
  }

  function openPaymentConfirmation(payMode: "cash" | "qris") {
    if (cart.length === 0) return;
    if (needsTable && !selectedTable) {
      setTablePickerOpen(true);
      setToast("⚠️ Meja belum dipilih! Pilih meja terlebih dahulu sebelum bayar.");
      return;
    }
    const useDp = availableDpCredit > 0;
    setApplyDpInDirectPay(useDp);
    const estNet = Math.max(0, grandTotal - (useDp ? Math.min(availableDpCredit, grandTotal) : 0));
    setCashTendered(estNet);
    setConfirmPayMode(payMode);
  }

  async function triggerPostPaymentPrint(
    nextReceipt: ThermalReceiptData,
    baseToast: string
  ) {
    setLastReceipt({ ...nextReceipt, autoPrint: false });
    if (!autoPrintReceipt) {
      setToast(baseToast);
      return;
    }

    // Default: Silent direct print to Windows default printer (NO print preview dialog!)
    if (receiptConfig.silent_print_enabled !== false) {
      setToast(`${baseToast} • Mengirim ke printer default...`);
      try {
        const res = await printThermalReceiptDirect(nextReceipt);
        setToast(`${baseToast} • 🖨️ ${res.message}`);
      } catch (e) {
        setToast(
          `${baseToast} • ⚠️ Cetak otomatis gagal (${
            e instanceof Error ? e.message : "printer tidak siap"
          }). Membuka struk cadangan.`
        );
        setReceiptData({ ...nextReceipt, autoPrint: false });
      }
      return;
    }

    // Only if Admin explicitly disabled Silent Print -> show browser preview modal
    setToast(baseToast);
    setReceiptData({ ...nextReceipt, autoPrint: true });
  }

  async function finalizeOrder(action: "kitchen_only" | "cash" | "qris") {
    if (cart.length === 0) return;
    if (needsTable && !selectedTable) {
      setTablePickerOpen(true);
      setToast("⚠️ Pilih meja terlebih dahulu.");
      return;
    }
    const targetPayable =
      action !== "kitchen_only" ? netDirectPayable : grandTotal;
    if (action === "cash" && cashTendered < targetPayable) {
      setToast(`❌ Uang tunai kurang! Sisa tagihan ${formatRp(targetPayable)}.`);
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

      // 0. For Dine-In / Booking, ensure an active TableSession exists.
      // If table has an unchecked-in reservation, automatically check-in so DP credit & pre-orders attach!
      let activeSessionId: string | null = null;
      if (needsTable && selectedTable) {
        if (pendingBooking) {
          const checkin = await authFetch<{ table_session: TableSession }>(
            `/bookings/${pendingBooking.id}/check-in`,
            { method: "POST" }
          );
          activeSessionId = checkin.table_session.id;
        } else if (tableBill?.active_session?.id) {
          activeSessionId = tableBill.active_session.id;
        } else {
          const openedSession = await authFetch<TableSession>("/table-sessions", {
            method: "POST",
            body: JSON.stringify({
              branch_id: BRANCH_KEMANG_ID,
              table_id: selectedTable.id,
              guest_count: Math.max(1, selectedTable.capacity || 2),
            }),
          });
          activeSessionId = openedSession.id;
        }
      }

      // 1. Create order -> Backend automatically verifies staff JWT & broadcasts to KDS Dapur!
      const order = await authFetch<Order>("/orders", {
        method: "POST",
        body: JSON.stringify({
          branch_id: BRANCH_KEMANG_ID,
          order_type: mode,
          table_session_id: activeSessionId,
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
      const shouldApplyDp = applyDpInDirectPay && availableDpCredit > 0;

      if (action === "cash") {
        // 2. Record cash payment (automatically deducting Reservation DP credit if enabled!)
        const cashRes = await authFetch<{
          dp_credit_applied: number;
          net_payable: number;
          cash_received: number;
          change_amount: number;
        }>("/payments/cash", {
          method: "POST",
          body: JSON.stringify({
            order_id: order.id,
            cash_received: Math.max(cashTendered, targetPayable),
            apply_dp_credit: shouldApplyDp,
          }),
        });

        const adjustedOrder: Order = {
          ...order,
          promo_code:
            order.promo_code ||
            (cashRes.dp_credit_applied > 0 ? "DP-RESERVASI" : null),
          discount_amount: order.discount_amount + (cashRes.dp_credit_applied || 0),
          grand_total: cashRes.net_payable ?? order.grand_total,
          payment_status: "paid",
        };
        const nextReceipt: ThermalReceiptData = {
          order: adjustedOrder,
          cashierName: cashierLabel,
          paymentMethod: "TUNAI",
          cashReceived: cashRes.cash_received,
          changeAmount: cashRes.change_amount,
          autoPrint: autoPrintReceipt,
        };
        setConfirmPayMode(null);
        const msg =
          cashRes.dp_credit_applied > 0
            ? `✅ ${order.order_number} LUNAS! Potongan DP ${formatRp(cashRes.dp_credit_applied)} diterapkan & masuk KDS.`
            : `✅ ${order.order_number} (${resolvedLabel}) LUNAS Tunai & masuk KDS!`;
        void triggerPostPaymentPrint(nextReceipt, msg);
      } else if (action === "qris") {
        const payment = await authFetch<Payment>("/payments/qris", {
          method: "POST",
          body: JSON.stringify({
            order_id: order.id,
            provider: "midtrans",
            apply_dp_credit: shouldApplyDp,
          }),
        });
        setConfirmPayMode(null);
        if (payment.amount <= 0) {
          // Fully covered by Reservation DP Credit!
          const nextReceipt: ThermalReceiptData = {
            order: {
              ...order,
              promo_code: order.promo_code || "DP-RESERVASI",
              discount_amount: order.discount_amount + appliedDpPreview,
              grand_total: 0,
              payment_status: "paid",
            },
            cashierName: cashierLabel,
            paymentMethod: "QRIS DINAMIS",
            cashReceived: 0,
            changeAmount: 0,
            autoPrint: autoPrintReceipt,
          };
          void triggerPostPaymentPrint(
            nextReceipt,
            `✅ ${order.order_number} LUNAS penuh oleh Kredit DP Reservasi! Masuk Dapur (KDS).`
          );
        } else {
          setActiveQris({
            payment,
            order: {
              ...order,
              promo_code:
                order.promo_code ||
                (appliedDpPreview > 0 ? "DP-RESERVASI" : null),
              discount_amount: order.discount_amount + appliedDpPreview,
              grand_total: payment.amount,
            },
          });
        }
      } else {
        setToast(
          `🍳 ${order.order_number} (${resolvedLabel}) masuk ke Open Bill & langsung dikirim ke Dapur (KDS)!`
        );
      }

      // Reset cart & promo; keep selected table open & switch to Open Bill tab so cashier sees updated bill cleanly
      setCart([]);
      setPromoCode("");
      setShowPromoInput(false);
      setTakeawayCustomer("");
      await loadPosData();
      if (needsTable && selectedTable) {
        await loadTableBill(selectedTable.id, true);
      }
    } catch (e) {
      setToast(`❌ ${e instanceof Error ? e.message : "Gagal memproses order"}`);
    } finally {
      setBusy(false);
    }
  }

  function openSettleCombinedModal(payMode: "cash" | "qris") {
    if (!tableBill?.active_session || tableBill.unpaid_orders_count <= 0) return;
    setSettleCashTendered(tableBill.net_unpaid_total);
    setPostSettleTableMode("cleaning");
    setSettleBillMode(payMode);
  }

  async function handleSettleCombinedBill() {
    if (!tableBill?.active_session || !settleBillMode) return;
    const netPayable = tableBill.net_unpaid_total;
    if (settleBillMode === "cash" && settleCashTendered < netPayable) {
      setToast(`❌ Uang tunai kurang! Sisa tagihan bersih ${formatRp(netPayable)}.`);
      return;
    }

    const shouldClose = postSettleTableMode !== "keep_occupied";
    const markCleaning = postSettleTableMode === "cleaning";

    setBusy(true);
    try {
      const res = await authFetch<SettleTableSessionResponse>(
        `/table-sessions/${tableBill.active_session.id}/settle`,
        {
          method: "POST",
          body: JSON.stringify({
            method: settleBillMode,
            cash_received: settleBillMode === "cash" ? settleCashTendered : netPayable,
            close_table: settleBillMode === "cash" || netPayable === 0 ? shouldClose : false,
            mark_cleaning: markCleaning,
            provider: "midtrans",
          }),
        }
      );

      const cashierLabel = staffName || shift?.cashier_name || "Kasir";
      setSettleBillMode(null);

      if (settleBillMode === "cash" || netPayable === 0) {
        const nextReceipt: ThermalReceiptData = {
          order: { ...res.combined_order, payment_status: "paid" },
          cashierName: cashierLabel,
          paymentMethod: "TUNAI",
          cashReceived: res.cash_received,
          changeAmount: res.change_amount,
          autoPrint: autoPrintReceipt,
        };
        const msg = res.table_closed
          ? res.table_status === "cleaning"
            ? `✅ ${res.table_label} LUNAS (${res.settled_order_ids.length} order)! Meja ditandai "Perlu Dibersihkan".`
            : `✅ ${res.table_label} LUNAS (${res.settled_order_ids.length} order) & meja langsung dikosongkan!`
          : `✅ ${res.table_label} LUNAS (${res.settled_order_ids.length} order)! Meja berstatus Terisi • Lunas.`;
        void triggerPostPaymentPrint(nextReceipt, msg);
        if (res.table_closed) {
          setSelectedTableId("");
          setTableBill(null);
        } else if (selectedTable) {
          await loadTableBill(selectedTable.id);
        }
        await loadPosData();
      } else if (res.qris_payment) {
        setActiveQris({
          payment: res.qris_payment,
          order: res.combined_order,
          isCombinedSettle: true,
          sessionIdToClose: shouldClose ? res.session_id : null,
          markCleaningOnClose: markCleaning,
        });
      }
    } catch (e) {
      setToast(`❌ ${e instanceof Error ? e.message : "Gagal melunasi Open Bill"}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseTableSession(force = false, markCleaning = false) {
    if (!tableBill?.active_session) return;
    if (!force && tableBill.net_unpaid_total > 0) {
      setManagerPinInput("");
      setForceCloseReason("");
      setForceCloseError(null);
      setForceCloseMarkCleaning(true);
      setConfirmForceClose(true);
      return;
    }

    if (force && !managerPinInput.trim()) {
      setForceCloseError("Wajib masukkan PIN otorisasi Manager atau Owner.");
      return;
    }

    setBusy(true);
    setForceCloseError(null);
    try {
      const closedLabel = tableBill.table.label;
      await authFetch(`/table-sessions/${tableBill.active_session.id}/close`, {
        method: "POST",
        body: JSON.stringify({
          mark_cleaning: force ? forceCloseMarkCleaning : markCleaning,
          manager_pin: force ? managerPinInput.trim() : null,
          reason: force ? forceCloseReason.trim() || null : null,
        }),
      });
      const wasCleaning = force ? forceCloseMarkCleaning : markCleaning;
      setConfirmForceClose(false);
      setManagerPinInput("");
      setForceCloseReason("");
      setSelectedTableId("");
      setTableBill(null);
      setCart([]);
      setToast(
        wasCleaning
          ? `✨ Sesi ${closedLabel} ditutup — meja ditandai "Perlu Dibersihkan" (tercatat di log).`
          : `✅ Meja ${closedLabel} berhasil dikosongkan dan siap untuk tamu berikutnya.`
      );
      await loadPosData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gagal mengosongkan meja";
      if (force) {
        setForceCloseError(msg);
      } else {
        setToast(`❌ ${msg}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkTableClean(tableId: string, label: string) {
    setBusy(true);
    try {
      await authFetch(`/branches/${BRANCH_KEMANG_ID}/tables/${tableId}/mark-clean`, {
        method: "POST",
      });
      setToast(`✅ ${label} sudah bersih & kembali Kosong (Hijau)!`);
      await loadPosData();
      if (selectedTableId === tableId) {
        await loadTableBill(tableId);
      }
    } catch (e) {
      setToast(`❌ ${e instanceof Error ? e.message : "Gagal menandai meja bersih"}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseShift() {
    try {
      const res = await authFetch<{ cash_variance: number }>(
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
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#FDFCF6] pb-20 text-[#1F3A2B] lg:h-screen lg:overflow-hidden lg:pb-0">
      {/* Vibrant Matcha Header (Compact & Responsive for PC, Tablet & Smartphone) */}
      <header className="shrink-0 bg-[#5D9668] px-3 py-2 text-white shadow-sm sm:px-4 sm:py-2.5">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <CafeBrandLogo
              logoUrl={brand.logo_url}
              cafeName={brand.name}
              size="sm"
              variant="light"
            />
            <div className="min-w-0">
              <p className="font-display truncate text-sm font-extrabold leading-tight sm:text-base">
                POS Kasir — {brand.name}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#E5F3E7] sm:text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="h-3 w-3" />
                  <strong className="text-white">{staffName || shift?.cashier_name}</strong>
                </span>
                <span>•</span>
                <span className="tabular-nums">
                  Kas:{" "}
                  <strong className="rounded bg-[#FEF5D4] px-1.5 py-0.5 text-[#1F3A2B]">
                    {formatRp(shift?.expected_cash || 2845000)}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="order-3 flex w-full items-center justify-between gap-2 sm:order-2 sm:w-auto">
            <div className="flex flex-1 items-center gap-1 rounded-xl bg-[#477A52] p-1 text-xs font-bold sm:flex-initial">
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
                  className={`flex-1 rounded-lg px-2.5 py-1.5 transition sm:flex-initial sm:px-3.5 ${
                    mode === m.id
                      ? "bg-[#EE6C4D] text-white shadow-2xs"
                      : "text-[#E5F3E7] hover:text-white"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="order-2 flex items-center gap-1.5 sm:order-3 sm:gap-2">
            <Link
              href="/display"
              target="_blank"
              title="Buka Layar Display Menu TV untuk Pelanggan di Layar Terpisah"
              className="hidden items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-white/25 md:inline-flex"
            >
              <Monitor className="h-3.5 w-3.5 text-[#FEF5D4]" />
              <span>Display TV</span>
            </Link>
            {canOpenDashboard && (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1 rounded-xl bg-white/20 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/30 sm:px-3 sm:py-2"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dashboard</span>
              </Link>
            )}
            <button
              onClick={() => setCloseShiftModal(true)}
              className="rounded-xl bg-[#FEF5D4] px-2.5 py-1.5 text-[11px] font-bold text-[#92400E] hover:brightness-95 sm:px-3.5 sm:py-2 sm:text-xs"
            >
              Shift
            </button>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1 rounded-xl bg-[#FCE4E4] px-2.5 py-1.5 text-[11px] font-bold text-[#DC2626] hover:brightness-95 sm:px-3.5 sm:py-2 sm:text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div className="shrink-0 border-b border-[#F5DF98] bg-[#FEF5D4] px-4 py-1.5 text-center text-xs font-bold text-[#1F3A2B]">
          {toast}
          <button onClick={() => setToast(null)} className="ml-4 underline">
            Tutup
          </button>
        </div>
      )}

      {/* Mandatory Table Banner if Dine-In/Booking and table not chosen yet */}
      {needsTable && !selectedTable && (
        <div className="shrink-0 border-b-2 border-[#EE6C4D] bg-[#FCE4E4] px-4 py-2 text-center text-xs font-extrabold text-[#DC2626]">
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

      {/* Fixed-Viewport Split Workspace (No More Endless Page Scrolling!) */}
      <div className="mx-auto grid w-full max-w-[1600px] flex-1 gap-3 p-3 lg:min-h-0 lg:grid-cols-12 lg:overflow-hidden">
        <section className="flex flex-col lg:col-span-8 lg:min-h-0">
          {/* Sticky Search + Quick Filter Bar */}
          <div className="shrink-0 space-y-2 rounded-2xl border border-[#DCE7DD] bg-white p-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D9668]" />
                <input
                  type="text"
                  placeholder="Cari menu cepat (ketik nama kopi/makanan)..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] py-2 pl-9 pr-8 text-xs font-semibold focus:border-[#5D9668] focus:bg-white focus:outline-none"
                />
                {search && (
                  <button
                    onClick={() => setSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C7265] hover:text-[#1F3A2B]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                onClick={() => setBestSellerOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                  bestSellerOnly
                    ? "border-[#F59E0B] bg-[#FEF5D4] text-[#92400E]"
                    : "border-[#DCE7DD] bg-[#FDFCF6] text-[#5C7265] hover:bg-[#E5F3E7]"
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${bestSellerOnly ? "fill-[#F59E0B] text-[#F59E0B]" : ""}`} />
                Favorit
              </button>

              <button
                onClick={() => setCompactGrid((v) => !v)}
                title="Ubah kerapatan grid menu"
                className="inline-flex items-center gap-1 rounded-xl border border-[#B8DABF] bg-[#E5F3E7]/70 px-3 py-2 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#E5F3E7]"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[#5D9668]" />
                {compactGrid ? "Mode Padat" : "Mode Besar"}
              </button>

              <span className="hidden rounded-lg bg-[#FDFCF6] px-2.5 py-1.5 text-[11px] font-extrabold text-[#5C7265] sm:inline-block">
                {filteredItems.length} menu
              </span>
            </div>

            {/* Clean Category Pills with Counts */}
            <div className="flex flex-wrap gap-1.5 max-h-[72px] overflow-y-auto pr-0.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                    selectedCategory === cat
                      ? "border-[#5D9668] bg-[#5D9668] text-white shadow-2xs"
                      : "border-[#B8DABF] bg-[#E5F3E7]/50 text-[#1F3A2B] hover:bg-[#E5F3E7]"
                  }`}
                >
                  {cat}{" "}
                  <span className={selectedCategory === cat ? "text-[#E5F3E7]" : "text-[#5C7265]"}>
                    ({categoryCounts[cat] || 0})
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Independently Scrollable Compact Menu Grid */}
          <div
            className={`mt-2.5 grid gap-2.5 lg:flex-1 lg:min-h-0 lg:content-start lg:overflow-y-auto lg:pr-1 ${
              compactGrid
                ? "grid-cols-2 sm:grid-cols-3 xl:grid-cols-4"
                : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
            }`}
          >
            {filteredItems.map((item) => {
              const inCart = cart.find((c) => c.menu.id === item.id)?.quantity || 0;
              return (
                <div
                  key={item.id}
                  onClick={() => addOrStep(item, 1)}
                  className={`cursor-pointer rounded-2xl border-2 bg-white transition hover:shadow-md ${
                    compactGrid ? "p-2.5" : "p-3"
                  } ${
                    inCart > 0
                      ? "border-[#EE6C4D] bg-[#FEF5D4]/35"
                      : "border-[#DCE7DD] hover:border-[#5D9668]"
                  } ${!item.is_available ? "opacity-50" : ""}`}
                >
                  <div className="flex items-start gap-2.5">
                    <img
                      src={item.image_url}
                      alt={item.name}
                      className={`${
                        compactGrid ? "h-12 w-12" : "h-16 w-16"
                      } shrink-0 rounded-xl object-cover`}
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`line-clamp-2 font-extrabold leading-snug ${
                          compactGrid ? "text-xs" : "text-sm"
                        }`}
                      >
                        {item.name}
                      </p>
                      <p
                        className={`tabular-nums mt-0.5 font-extrabold text-[#EE6C4D] ${
                          compactGrid ? "text-xs" : "text-sm"
                        }`}
                      >
                        {formatRp(item.price)}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-1 text-[10px]">
                        <span
                          className={`truncate font-bold ${
                            !item.is_available
                              ? "rounded bg-[#FCE4E4] px-1.5 py-0.5 text-[#DC2626]"
                              : (item.stock_portion ?? 99) <= 5
                              ? "rounded bg-[#FEF5D4] px-1.5 py-0.5 text-[#B45309]"
                              : (item.stock_portion ?? 20) <= 10
                              ? "text-[#D97706]"
                              : "text-[#2F855A]"
                          }`}
                        >
                          {!item.is_available
                            ? "HABIS (86)"
                            : item.stock_portion !== null &&
                              item.stock_portion !== undefined &&
                              item.stock_portion <= 5
                            ? `⚠️ Sisa ${item.stock_portion}`
                            : `Sisa ${item.stock_portion ?? "∞"}`}
                        </span>
                        {inCart > 0 && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#5D9668] p-0.5 text-white"
                          >
                            <button
                              type="button"
                              aria-label="Kurangi"
                              onClick={() => addOrStep(item, -1)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/15 hover:bg-white/25"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="tabular-nums min-w-[1.25rem] text-center text-[11px] font-extrabold">
                              {inCart}
                            </span>
                            <button
                              type="button"
                              aria-label="Tambah"
                              onClick={() => addOrStep(item, 1)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/15 hover:bg-white/25"
                            >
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
            {filteredItems.length === 0 && (
              <div className="col-span-full flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#B8DABF] bg-white py-12 text-center text-xs text-[#5C7265]">
                <Search className="h-7 w-7 text-[#B8DABF]" />
                <p className="mt-2 font-bold">Menu tidak ditemukan</p>
                <button
                  onClick={() => {
                    setSearch("");
                    setSelectedCategory("Semua");
                    setBestSellerOnly(false);
                  }}
                  className="mt-2 rounded-lg bg-[#E5F3E7] px-3 py-1 font-extrabold text-[#1F3A2B]"
                >
                  Reset Pencarian
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Right Panel: Side-by-Side on Desktop (lg:) + Native Slide-Up Bottom Sheet on Tablet & HP (<1024px) */}
        <div
          className={
            mobileCartOpen
              ? "fixed inset-0 z-40 flex flex-col justify-end bg-[#1F3A2B]/65 backdrop-blur-xs lg:static lg:inset-auto lg:z-auto lg:col-span-4 lg:block lg:h-full lg:min-h-0 lg:bg-transparent lg:backdrop-blur-none"
              : "hidden lg:col-span-4 lg:block lg:h-full lg:min-h-0"
          }
          onClick={() => {
            if (mobileCartOpen) setMobileCartOpen(false);
          }}
        >
        <aside
          id="pos-cart-panel"
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[88vh] w-full flex-col rounded-t-3xl border-2 border-[#B8DABF] bg-white p-3.5 shadow-2xl lg:h-full lg:max-h-none lg:min-h-0 lg:overflow-hidden lg:rounded-2xl lg:shadow-sm"
        >
          {/* Tablet & HP Bottom Sheet Handle + Close Button */}
          <div className="mb-2 flex items-center justify-between border-b border-[#DCE7DD] pb-2 lg:hidden">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#477A52]">
              <ShoppingBag className="h-4 w-4" />
              Keranjang &amp; Pembayaran
            </span>
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              className="inline-flex items-center gap-1 rounded-xl bg-[#E5F3E7] px-3 py-1.5 text-xs font-extrabold text-[#1F3A2B]"
            >
              <X className="h-3.5 w-3.5" />
              Kembali ke Menu
            </button>
          </div>
          {/* Compact Single-Row Table Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#DCE7DD] pb-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h2 className="font-display truncate text-base font-extrabold">
                  {mode === "takeaway" ? (
                    "Take Away"
                  ) : selectedTable ? (
                    <span className="text-[#1F3A2B]">{selectedTable.label}</span>
                  ) : (
                    <span className="text-[#DC2626]">Pilih Meja!</span>
                  )}
                </h2>
                {needsTable && tableBill?.active_session && (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      tableBill.net_unpaid_total > 0
                        ? "bg-[#FCE4E4] text-[#DC2626]"
                        : "bg-[#CCFBF1] text-[#0F766E]"
                    }`}
                  >
                    PIN {tableBill.active_session.session_pin}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-[#5C7265]">
                {mode === "takeaway" ? (
                  <span>Bawa Pulang • Service 0%</span>
                ) : selectedTable?.status === "cleaning" ? (
                  <span className="text-[#C2410C]">✨ Perlu Dibersihkan</span>
                ) : tableBill?.active_session ? (
                  <>
                    <span
                      className={
                        tableBill.net_unpaid_total > 0 ? "text-[#DC2626]" : "text-[#0F766E]"
                      }
                    >
                      {tableBill.net_unpaid_total > 0 ? "Belum Bayar" : "Terisi • Lunas"}
                    </span>
                    <span>•</span>
                    <span
                      className={`inline-flex items-center gap-0.5 ${
                        tableBill.overstay_warning ? "font-extrabold text-[#DC2626]" : ""
                      }`}
                    >
                      <Clock className="h-2.5 w-2.5" />
                      {tableBill.elapsed_minutes} mnt
                    </span>
                  </>
                ) : (
                  <span>{selectedTable ? `${selectedTable.floor} • Kosong` : "Belum ada meja dipilih"}</span>
                )}
              </div>
            </div>

            {needsTable ? (
              <div className="flex shrink-0 items-center gap-1.5">
                {tableBill?.active_session && (
                  <button
                    disabled={busy}
                    onClick={() => handleCloseTableSession(false)}
                    title="Tutup sesi & kosongkan meja"
                    className="inline-flex items-center gap-1 rounded-xl border border-[#EE6C4D]/40 bg-[#FCE4E4] px-2.5 py-1.5 text-[11px] font-extrabold text-[#DC2626] transition hover:bg-[#EE6C4D] hover:text-white disabled:opacity-50"
                  >
                    <DoorOpen className="h-3.5 w-3.5" />
                    Kosongkan
                  </button>
                )}
                <button
                  onClick={() => setTablePickerOpen(true)}
                  className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                    selectedTable
                      ? "border border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B] hover:bg-[#5D9668] hover:text-white"
                      : "bg-[#EE6C4D] text-white animate-pulse"
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  {selectedTable ? "Ganti" : "Pilih"}
                </button>
              </div>
            ) : (
              <input
                type="text"
                placeholder="Nama tamu..."
                value={takeawayCustomer}
                onChange={(e) => setTakeawayCustomer(e.target.value)}
                className="w-36 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-1.5 text-xs font-bold"
              />
            )}
          </div>

          {/* Cleaning Table Quick Banner */}
          {needsTable && selectedTable?.status === "cleaning" && (
            <div className="mt-2.5 shrink-0 flex items-center justify-between gap-2 rounded-xl border border-[#EA580C]/40 bg-[#FFEDD5] px-3 py-2 text-[11px]">
              <span className="font-extrabold text-[#9A3412]">✨ Meja perlu dibersihkan</span>
              <button
                disabled={busy}
                onClick={() => handleMarkTableClean(selectedTable.id, selectedTable.label)}
                className="shrink-0 rounded-lg bg-[#EA580C] px-2.5 py-1 font-extrabold text-white hover:bg-[#C2410C]"
              >
                Sudah Bersih
              </button>
            </div>
          )}

          {/* Active Reservation Banner (Instant Check-In + Exact Deposit vs Table Fee Visibility) */}
          {needsTable && pendingBooking && (
            <div className="mt-2.5 shrink-0 rounded-xl border border-[#F5DF98] bg-[#FEF5D4] px-3 py-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-extrabold text-[#92400E]">
                    📅 Reservasi: {pendingBooking.customer_name} ({pendingBooking.booking_code})
                  </p>
                  <p className="text-[10px] font-bold text-[#B45309]">
                    {pendingBookingEligibleDp > 0
                      ? `Saldo Deposit ${formatRp(pendingBookingEligibleDp)} siap memotong tagihan`
                      : pendingBooking.booking_fee_mode === "table_fee" &&
                        (pendingBooking.booking_fee_amount ?? 0) > 0
                      ? `Booking Fee ${formatRp(pendingBooking.booking_fee_amount ?? 0)} (Biaya Meja Murni — tidak memotong menu)`
                      : "Reservasi terkonfirmasi • Klik Check-In saat tamu tiba"}
                  </p>
                  {pendingBooking.preorder_summary && (
                    <p className="mt-0.5 truncate text-[10px] font-semibold text-[#1F3A2B]">
                      Pre-Order: {pendingBooking.preorder_summary}
                    </p>
                  )}
                </div>
                <button
                  disabled={busy}
                  onClick={() => handleQuickCheckInBooking(pendingBooking.id)}
                  className="shrink-0 rounded-lg bg-[#5D9668] px-2.5 py-1.5 text-[10px] font-extrabold text-white hover:bg-[#477A52]"
                >
                  Check-In
                </button>
              </div>
            </div>
          )}

          {/* Clean 2-Tab Switcher (Separates Open Bill vs New Cart so NOTHING ever stacks/clips!) */}
          {needsTable && selectedTable && (loadingBill || tableBill?.active_session) && (
            <div className="mt-2.5 grid shrink-0 grid-cols-2 gap-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-1 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => setRightPanelTab("cart")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  rightPanelTab === "cart"
                    ? "bg-[#5D9668] text-white shadow-2xs"
                    : "text-[#5C7265] hover:bg-[#E5F3E7]/60"
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>Order Baru</span>
                {cart.length > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      rightPanelTab === "cart"
                        ? "bg-white text-[#1F3A2B]"
                        : "bg-[#EE6C4D] text-white"
                    }`}
                  >
                    {cart.reduce((s, c) => s + c.quantity, 0)}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setRightPanelTab("bill")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  rightPanelTab === "bill"
                    ? "bg-[#EE6C4D] text-white shadow-2xs"
                    : "text-[#92400E] hover:bg-[#FEF5D4]"
                }`}
              >
                <Receipt className="h-3.5 w-3.5" />
                <span>Open Bill ({tableBill?.orders.length || 0})</span>
                {tableBill && tableBill.net_unpaid_total > 0 && (
                  <span
                    className={`tabular-nums rounded-full px-1.5 py-0.5 text-[10px] ${
                      rightPanelTab === "bill"
                        ? "bg-white text-[#EE6C4D]"
                        : "bg-[#FCE4E4] text-[#DC2626]"
                    }`}
                  >
                    {Math.round(tableBill.net_unpaid_total / 1000)}rb
                  </span>
                )}
              </button>
            </div>
          )}

          {/* ==================== TAB A: OPEN BILL MEJA (SPACIOUS FULL-PANEL VIEW) ==================== */}
          {rightPanelTab === "bill" && needsTable && tableBill?.active_session ? (
            <>
              <div className="mt-2.5 flex-1 min-h-0 space-y-2 overflow-y-auto pr-0.5">
                {tableBill.overstay_warning && (
                  <div className="flex items-center gap-2 rounded-xl border border-[#EE6C4D] bg-[#FCE4E4] px-3 py-2 text-[11px] font-bold text-[#DC2626]">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      Tamu sudah duduk {tableBill.elapsed_minutes} menit — silakan cek apakah sudah selesai.
                    </span>
                  </div>
                )}

                {loadingBill && tableBill.orders.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#5C7265]">Memuat Open Bill...</p>
                ) : tableBill.orders.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#B8DABF] py-10 text-center text-xs text-[#5C7265]">
                    <Receipt className="h-8 w-8 text-[#B8DABF]" />
                    <p className="mt-2 font-bold">Belum ada order pada sesi meja ini.</p>
                    <button
                      onClick={() => setRightPanelTab("cart")}
                      className="mt-3 rounded-xl bg-[#5D9668] px-4 py-2 font-extrabold text-white"
                    >
                      + Tambah Order Pertama
                    </button>
                  </div>
                ) : (
                  tableBill.orders.map((ord, idx) => {
                    const isPaid = ord.payment_status === "paid";
                    const kitchenBadge =
                      ord.status === "served"
                        ? "Disajikan"
                        : ord.status === "ready"
                        ? "Siap Antar"
                        : ord.status === "preparing"
                        ? "Dimasak"
                        : "Antre Dapur";
                    return (
                      <div
                        key={ord.id}
                        className="rounded-2xl border border-[#F5DF98] bg-[#FEF5D4]/35 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="font-extrabold text-[#1F3A2B]">
                              Order #{idx + 1} • {ord.order_number}
                            </span>
                            {ord.order_type === "booking_preorder" && (
                              <span className="rounded-md bg-[#E3F0FB] px-1.5 py-0.5 text-[10px] font-extrabold text-[#1D4ED8]">
                                {ord.promo_code === "DP-50%-PREORDER"
                                  ? "Pre-Order (Sisa 50%)"
                                  : "Pre-Order Web"}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="rounded-md bg-[#E5F3E7] px-1.5 py-0.5 text-[10px] font-bold text-[#2F855A]">
                              {kitchenBadge}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                                isPaid
                                  ? "bg-[#5D9668] text-white"
                                  : "bg-[#FCE4E4] text-[#DC2626]"
                              }`}
                            >
                              {isPaid ? "LUNAS" : "BELUM BAYAR"}
                            </span>
                          </div>
                        </div>
                        <div className="mt-2 space-y-1 text-[11px] text-[#5C7265]">
                          {ord.items.map((it) => (
                            <div key={it.id} className="flex justify-between gap-2">
                              <span className="truncate font-semibold text-[#1F3A2B]">
                                {it.quantity}× {it.menu_name}
                                {it.allergy_note && (
                                  <span className="ml-1 font-normal text-[#B45309]">
                                    (*{it.allergy_note})
                                  </span>
                                )}
                              </span>
                              <span className="tabular-nums shrink-0 font-bold text-[#1F3A2B]">
                                {formatRp(it.unit_price * it.quantity)}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-2 flex justify-between border-t border-dashed border-[#DCE7DD] pt-1.5 text-[11px] font-extrabold">
                          <span className="text-[#5C7265]">
                            {ord.promo_code === "DP-50%-PREORDER" && !isPaid
                              ? `Sisa 50% (Sudah DP ${formatRp(ord.discount_amount)})`
                              : "Total (+Service & PBJT)"}
                          </span>
                          <span className="tabular-nums text-[#1F3A2B]">
                            {formatRp(ord.grand_total)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Clean Sticky Footer for Open Bill Settlement */}
              <div className="mt-2.5 shrink-0 space-y-2 border-t border-[#DCE7DD] pt-2.5">
                {tableBill.dp_credit > 0 && (
                  <div className="flex justify-between text-xs font-extrabold text-[#0F766E]">
                    <span>Potongan Kredit DP Web</span>
                    <span className="tabular-nums">-{formatRp(tableBill.dp_credit)}</span>
                  </div>
                )}
                {tableBill.paid_total > 0 && (
                  <div className="flex justify-between text-[11px] font-bold text-[#2F855A]">
                    <span>Sudah Dibayar</span>
                    <span className="tabular-nums">{formatRp(tableBill.paid_total)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between text-sm font-extrabold">
                  <span>Sisa Tagihan Meja</span>
                  <span className="tabular-nums text-lg text-[#EE6C4D]">
                    {formatRp(tableBill.net_unpaid_total)}
                  </span>
                </div>

                {tableBill.unpaid_orders_count > 0 ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={busy}
                      onClick={() => openSettleCombinedModal("qris")}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EE6C4D] py-3 text-xs font-extrabold text-white shadow-xs hover:bg-[#DC5A3B] disabled:opacity-50"
                    >
                      <QrCode className="h-4 w-4" />
                      Bayar Bill QRIS
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => openSettleCombinedModal("cash")}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#5D9668] py-3 text-xs font-extrabold text-white hover:bg-[#477A52] disabled:opacity-50"
                    >
                      <Banknote className="h-4 w-4" />
                      Bayar Bill Tunai
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={busy}
                      onClick={() => handleCloseTableSession(false, true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EA580C] py-2.5 text-xs font-extrabold text-white hover:bg-[#C2410C]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Tamu Pulang (Bersih)
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => handleCloseTableSession(false, false)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#5D9668] py-2.5 text-xs font-extrabold text-white hover:bg-[#477A52]"
                    >
                      <DoorOpen className="h-3.5 w-3.5" />
                      Kosongkan Langsung
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setRightPanelTab("cart")}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#B8DABF] bg-[#E5F3E7]/60 py-2 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#E5F3E7]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Pesanan Baru ke Meja Ini
                </button>
              </div>
            </>
          ) : (
            /* ==================== TAB B: NEW ORDER / ADD-ON CART (SPACIOUS!) ==================== */
            <>
              <div className="mt-2.5 flex-1 min-h-0 space-y-2 overflow-y-auto pr-0.5">
                {cart.length === 0 ? (
                  <div className="flex h-full min-h-[160px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#DCE7DD] py-8 text-center text-xs text-[#5C7265]">
                    <Coffee className="h-8 w-8 text-[#B8DABF]" />
                    <p className="mt-2 font-bold text-[#1F3A2B]">
                      {needsTable && !selectedTable
                        ? "Pilih meja terlebih dahulu"
                        : tableBill?.active_session
                        ? "Siap Tambah Order Baru"
                        : "Keranjang Masih Kosong"}
                    </p>
                    <p className="mt-0.5 max-w-[210px] text-[11px]">
                      Ketuk kartu menu di sebelah kiri untuk memasukkan pesanan.
                    </p>
                  </div>
                ) : (
                  cart.map((line) => (
                    <div
                      key={line.menu.id}
                      className="rounded-xl border border-[#DCE7DD] bg-[#E5F3E7]/45 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-extrabold text-[#1F3A2B]">
                            {line.menu.name}
                          </p>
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
                            className="rounded-md p-1 text-[#DC2626] hover:bg-[#FCE4E4]"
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

              {/* Ultra-Compact Sticky Checkout Footer for New Order */}
              <div className="mt-2.5 shrink-0 space-y-2 border-t border-[#DCE7DD] pt-2.5">
                {showPromoInput || promoCode ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      placeholder="Kode promo (BOTANI15 / PENDOPO20K)"
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value)}
                      className="flex-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-1.5 text-xs font-bold uppercase focus:border-[#5D9668] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPromoCode("");
                        setShowPromoInput(false);
                      }}
                      className="rounded-lg p-1.5 text-[#5C7265] hover:bg-[#E5F3E7]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : null}

                <div className="space-y-0.5 text-xs">
                  <div className="flex items-center justify-between text-[11px] text-[#5C7265]">
                    <span>
                      Subtotal ({cart.reduce((s, c) => s + c.quantity, 0)} item)
                      {pbjtByCafe && svcByCafe
                        ? " • Harga Nett"
                        : ` + ${svcByCafe || mode === "takeaway" ? "" : `Svc ${svcBps / 100}%`}${
                            !svcByCafe && mode !== "takeaway" && !pbjtByCafe ? " & " : ""
                          }${pbjtByCafe ? "" : `PBJT ${pbjtBps / 100}%`}`}
                    </span>
                    <div className="flex items-center gap-2">
                      {!showPromoInput && !promoCode && (
                        <button
                          type="button"
                          onClick={() => setShowPromoInput(true)}
                          className="inline-flex items-center gap-0.5 font-bold text-[#5D9668] hover:underline"
                        >
                          <Tag className="h-3 w-3" />
                          Promo
                        </button>
                      )}
                      <span className="tabular-nums font-bold text-[#1F3A2B]">
                        {formatRp(subtotal + serviceCharge + pbjtTax)}
                      </span>
                    </div>
                  </div>
                  {estDiscount > 0 && (
                    <div className="flex justify-between text-[11px] font-bold text-[#2F855A]">
                      <span>Diskon ({promoCode.toUpperCase()})</span>
                      <span className="tabular-nums">-{formatRp(estDiscount)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-0.5 text-sm font-extrabold">
                    <span>Total Order Baru</span>
                    <span className="tabular-nums text-lg text-[#EE6C4D]">
                      {formatRp(grandTotal)}
                    </span>
                  </div>
                </div>

                {needsTable && (
                  <button
                    disabled={busy || cart.length === 0}
                    onClick={() => finalizeOrder("kitchen_only")}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#5D9668] bg-[#E5F3E7] px-3 py-2 text-xs font-extrabold text-[#1F3A2B] transition hover:bg-[#5D9668] hover:text-white disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {tableBill?.active_session
                      ? "+ Tambah ke Open Bill & Dapur"
                      : "Simpan Open Bill & Kirim Dapur"}
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    disabled={busy || cart.length === 0}
                    onClick={() => openPaymentConfirmation("qris")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EE6C4D] px-3 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#DC5A3B] disabled:opacity-40"
                  >
                    <QrCode className="h-4 w-4" />
                    Bayar QRIS
                  </button>
                  <button
                    disabled={busy || cart.length === 0}
                    onClick={() => openPaymentConfirmation("cash")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#5D9668] px-3 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#477A52] disabled:opacity-40"
                  >
                    <Banknote className="h-4 w-4" />
                    Bayar Tunai
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
                  <button
                    onClick={() =>
                      setToast("Mode Split Bill siap: pisah item ke transaksi berikutnya.")
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#F5DF98] bg-[#FEF5D4]/60 py-1.5 text-[#92400E]"
                  >
                    <Split className="h-3 w-3" />
                    Split Bill
                  </button>
                  <button
                    disabled={!lastReceipt}
                    onClick={() =>
                      lastReceipt && setReceiptData({ ...lastReceipt, autoPrint: false })
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] py-1.5 text-[#1F3A2B] disabled:opacity-40"
                  >
                    <Printer className="h-3 w-3" />
                    Struk Akhir
                  </button>
                </div>
              </div>
            </>
          )}
        </aside>
        </div>
      </div>

      {/* MODAL 1: MANDATORY TABLE-FIRST PICKER (VISUAL FLOOR PLAN MAP + CARD LIST) */}
      {tablePickerOpen && needsTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/70 p-3 backdrop-blur-xs sm:p-4">
          <div className="flex max-h-[94vh] w-full max-w-5xl flex-col rounded-3xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-4 shadow-2xl sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#DCE7DD] pb-3">
              <div>
                <span className="inline-block rounded-full bg-[#FEF5D4] px-3 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                  Langkah 1 Wajib • Pencegahan Salah Meja
                </span>
                <h2 className="font-display mt-1 text-xl font-extrabold text-[#1F3A2B] sm:text-2xl">
                  Pilih Meja Tamu Terlebih Dahulu
                </h2>
                <p className="text-xs text-[#5C7265]">
                  Ketuk langsung meja pada peta ruangan atau beralih ke tampilan kartu.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex rounded-xl border border-[#B8DABF] bg-[#E5F3E7] p-1 text-xs font-extrabold">
                  <button
                    onClick={() => setPickerView("map")}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 transition ${
                      pickerView === "map"
                        ? "bg-[#5D9668] text-white"
                        : "text-[#1F3A2B]"
                    }`}
                  >
                    <MapIcon className="h-3.5 w-3.5" />
                    Peta Denah
                  </button>
                  <button
                    onClick={() => setPickerView("grid")}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 transition ${
                      pickerView === "grid"
                        ? "bg-[#5D9668] text-white"
                        : "text-[#1F3A2B]"
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    Daftar Kartu
                  </button>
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
            </div>

            {/* Floor Zone Tabs inside Table Picker */}
            {pickerView === "map" && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(floorNames.length > 0
                    ? floorNames
                    : Array.from(new Set(tables.map((t) => t.floor)))
                  ).map((fl) => (
                    <button
                      key={fl}
                      onClick={() => setPickerFloor(fl)}
                      className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                        pickerFloor === fl
                          ? "border-[#5D9668] bg-[#5D9668] text-white"
                          : "border-[#B8DABF] bg-[#E5F3E7]/70 text-[#1F3A2B]"
                      }`}
                    >
                      {fl}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-bold">
                  <span className="inline-flex items-center gap-1 text-[#2F855A]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#2F855A]" /> Kosong
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#DC2626]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" /> Belum Bayar
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#0F766E]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0D9488]" /> Terisi • Lunas
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#C2410C]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#EA580C]" /> Perlu Bersih
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#B45309]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" /> Reservasi
                  </span>
                </div>
              </div>
            )}

            <div className="mt-3 flex-1 overflow-y-auto pr-0.5">
              {pickerView === "map" ? (
                <FloorPlanCanvas
                  tables={tables}
                  landmarks={landmarks}
                  liveSummaries={liveSummaries}
                  floorName={pickerFloor}
                  editable={false}
                  zoom={0.9}
                  selectedTableId={selectedTableId}
                  onSelectTable={(t) => {
                    setSelectedTableId(t.id);
                    setTablePickerOpen(false);
                    setToast(`Meja aktif dipilih: ${t.label} (${t.floor})`);
                  }}
                />
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {tables.map((t) => {
                    const isSelected = selectedTableId === t.id;
                    const sum = liveSummaries.find((s) => s.table_id === t.id);
                    const isPaidOccupied =
                      t.status === "occupied" &&
                      Boolean(sum?.session_id) &&
                      (sum?.net_unpaid_total ?? 0) === 0;
                    const statusBadge =
                      t.status === "available"
                        ? { label: "Kosong", cls: "bg-[#E5F3E7] border-[#5D9668] text-[#2F855A]" }
                        : t.status === "cleaning"
                        ? { label: "Perlu Bersih", cls: "bg-[#FFEDD5] border-[#EA580C] text-[#C2410C]" }
                        : isPaidOccupied
                        ? {
                            label: `Terisi • Lunas (${sum?.elapsed_minutes ?? 0}m)`,
                            cls: "bg-[#CCFBF1] border-[#0D9488] text-[#0F766E]",
                          }
                        : t.status === "occupied"
                        ? {
                            label: `Belum Bayar (${sum?.elapsed_minutes ?? 0}m)`,
                            cls: "bg-[#FCE4E4] border-[#EE6C4D] text-[#DC2626]",
                          }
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
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE7DD] pt-3">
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

            {/* Automatic Reservation DP Credit Deduction Toggle */}
            {availableDpCredit > 0 && (
              <label className="mt-3 flex items-start justify-between gap-2 rounded-xl border-2 border-[#0D9488]/40 bg-[#CCFBF1]/50 px-3.5 py-2.5 text-xs">
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={applyDpInDirectPay}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setApplyDpInDirectPay(next);
                      const nextPay = Math.max(
                        0,
                        grandTotal - (next ? Math.min(availableDpCredit, grandTotal) : 0)
                      );
                      setCashTendered(nextPay);
                    }}
                    className="mt-0.5 h-4 w-4 accent-[#0D9488]"
                  />
                  <div>
                    <p className="font-extrabold text-[#0F766E]">
                      Potong Kredit DP Reservasi
                    </p>
                    <p className="text-[10px] font-semibold text-[#115E59]">
                      DP tersedia {formatRp(availableDpCredit)}
                      {pendingBooking
                        ? ` (${pendingBooking.customer_name} • otomatis Check-In)`
                        : ""}
                    </p>
                  </div>
                </div>
                <span className="tabular-nums shrink-0 font-extrabold text-[#0F766E]">
                  -{formatRp(appliedDpPreview)}
                </span>
              </label>
            )}

            <div className="mt-3 space-y-1 rounded-xl bg-[#E5F3E7] px-4 py-3">
              {appliedDpPreview > 0 && (
                <div className="flex items-center justify-between text-[11px] font-bold text-[#5C7265]">
                  <span>Total Pesanan (sebelum DP)</span>
                  <span className="tabular-nums line-through">{formatRp(grandTotal)}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#1F3A2B]">
                  {appliedDpPreview > 0 ? "Sisa Harus Dibayar" : "Total Tagihan"}
                </span>
                <span className="tabular-nums text-2xl font-extrabold text-[#EE6C4D]">
                  {formatRp(netDirectPayable)}
                </span>
              </div>
            </div>

            {/* Cash Denominations & Change Calculator */}
            {confirmPayMode === "cash" && (
              <div className="mt-4 space-y-2.5 text-xs">
                <label className="block font-bold">
                  Uang Tunai Diterima (Rp)
                  <input
                    type="number"
                    min={netDirectPayable}
                    value={cashTendered}
                    onChange={(e) => setCashTendered(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3.5 py-2.5 text-lg font-extrabold"
                  />
                </label>

                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {[
                    { label: "Uang Pas", val: netDirectPayable },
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
                      cashTendered >= netDirectPayable ? "text-[#2F855A]" : "text-[#DC2626]"
                    }`}
                  >
                    {cashTendered >= netDirectPayable
                      ? formatRp(cashTendered - netDirectPayable)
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
                Langsung cetak struk {receiptConfig.paper_width_mm}mm ke printer default (tanpa dialog preview) &amp; kirim Dapur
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
                  busy || (confirmPayMode === "cash" && cashTendered < netDirectPayable)
                }
                onClick={() => finalizeOrder(confirmPayMode)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EE6C4D] py-3 text-xs font-extrabold text-white shadow-sm hover:bg-[#DC5A3B] disabled:opacity-50"
              >
                <ChefHat className="h-4 w-4" />
                {busy
                  ? "Memproses..."
                  : confirmPayMode === "cash" || netDirectPayable === 0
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
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-5 shadow-2xl sm:p-6">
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

      {/* MODAL 3B: COMBINED OPEN BILL SETTLEMENT CONFIRMATION */}
      {settleBillMode && tableBill && tableBill.active_session && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/70 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between border-b border-[#DCE7DD] pb-3">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#5D9668]">
                  Pelunasan Gabungan Open Bill ({settleBillMode === "cash" ? "Tunai" : "QRIS Dinamis"})
                </p>
                <h3 className="font-display text-xl font-extrabold text-[#1F3A2B]">
                  {tableBill.table.label} • {tableBill.unpaid_orders_count} Order Belum Lunas
                </h3>
              </div>
              <button
                onClick={() => setSettleBillMode(null)}
                className="rounded-lg p-1 text-[#5C7265] hover:bg-[#E5F3E7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-[#DCE7DD] bg-white p-3 text-xs">
              {tableBill.orders
                .filter((o) => o.payment_status !== "paid")
                .map((ord) => (
                  <div key={ord.id} className="border-b border-dashed border-[#DCE7DD] pb-1.5 last:border-b-0 last:pb-0">
                    <p className="text-[10px] font-extrabold text-[#5D9668]">{ord.order_number}</p>
                    {ord.items.map((it) => (
                      <div key={it.id} className="flex justify-between gap-2">
                        <span className="truncate font-semibold">
                          {it.quantity}× {it.menu_name}
                        </span>
                        <span className="tabular-nums shrink-0 font-extrabold">
                          {formatRp(it.unit_price * it.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
            </div>

            <div className="mt-3 space-y-1 rounded-xl bg-[#E5F3E7] px-4 py-3 text-xs">
              <div className="flex justify-between text-[#5C7265]">
                <span>Subtotal Item</span>
                <span className="tabular-nums font-bold text-[#1F3A2B]">{formatRp(tableBill.unpaid_subtotal)}</span>
              </div>
              {tableBill.unpaid_discount > 0 && (
                <div className="flex justify-between font-bold text-[#2F855A]">
                  <span>Diskon Promo</span>
                  <span className="tabular-nums">-{formatRp(tableBill.unpaid_discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#5C7265]">
                <span>Service + PBJT</span>
                <span className="tabular-nums font-bold text-[#1F3A2B]">
                  {formatRp(tableBill.unpaid_service_charge + tableBill.unpaid_tax)}
                </span>
              </div>
              {tableBill.dp_credit > 0 && (
                <div className="flex justify-between font-extrabold text-[#0F766E]">
                  <span>Potongan Kredit DP Booking Web</span>
                  <span className="tabular-nums">-{formatRp(tableBill.dp_credit)}</span>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-[#B8DABF] pt-2">
                <span className="font-extrabold text-[#1F3A2B]">Sisa Tagihan Bersih</span>
                <span className="tabular-nums text-2xl font-extrabold text-[#EE6C4D]">
                  {formatRp(tableBill.net_unpaid_total)}
                </span>
              </div>
            </div>

            {settleBillMode === "cash" && (
              <div className="mt-4 space-y-2.5 text-xs">
                <label className="block font-bold">
                  Uang Tunai Diterima (Rp)
                  <input
                    type="number"
                    min={tableBill.net_unpaid_total}
                    value={settleCashTendered}
                    onChange={(e) => setSettleCashTendered(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3.5 py-2.5 text-lg font-extrabold"
                  />
                </label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {[
                    { label: "Uang Pas", val: tableBill.net_unpaid_total },
                    { label: "Rp100rb", val: 100000 },
                    { label: "Rp200rb", val: 200000 },
                    { label: "Rp500rb", val: 500000 },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => setSettleCashTendered(btn.val)}
                      className="rounded-lg border border-[#B8DABF] bg-white py-1.5 text-[11px] font-bold hover:bg-[#E5F3E7]"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-xl border border-[#DCE7DD] bg-white px-3.5 py-2">
                  <span className="font-bold text-[#5C7265]">Kembalian</span>
                  <span
                    className={`tabular-nums text-base font-extrabold ${
                      settleCashTendered >= tableBill.net_unpaid_total
                        ? "text-[#2F855A]"
                        : "text-[#DC2626]"
                    }`}
                  >
                    {settleCashTendered >= tableBill.net_unpaid_total
                      ? formatRp(settleCashTendered - tableBill.net_unpaid_total)
                      : "Kurang!"}
                  </span>
                </div>
              </div>
            )}

            {/* 3-State Post-Settlement Table Control */}
            <div className="mt-4 space-y-2">
              <div className="rounded-xl border border-[#F5DF98] bg-[#FEF5D4]/60 p-3 text-xs">
                <p className="mb-2 font-extrabold text-[#92400E]">
                  Status Meja {tableBill.table.label} Setelah Lunas:
                </p>
                <div className="grid grid-cols-1 gap-1.5 text-[11px] font-bold sm:grid-cols-3">
                  {[
                    { id: "cleaning", label: "Perlu Bersih" },
                    { id: "available", label: "Langsung Kosong" },
                    { id: "keep_occupied", label: "Masih Duduk" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setPostSettleTableMode(
                          opt.id as "available" | "cleaning" | "keep_occupied"
                        )
                      }
                      className={`rounded-lg border px-2 py-2 text-center transition ${
                        postSettleTableMode === opt.id
                          ? "border-[#5D9668] bg-[#5D9668] text-white shadow-2xs"
                          : "border-[#DCE7DD] bg-white text-[#1F3A2B] hover:bg-[#E5F3E7]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5 text-xs font-bold text-[#1F3A2B]">
                <input
                  type="checkbox"
                  checked={autoPrintReceipt}
                  onChange={(e) => setAutoPrintReceipt(e.target.checked)}
                  className="h-4 w-4 accent-[#5D9668]"
                />
                <span className="inline-flex items-center gap-1.5">
                  <Printer className="h-3.5 w-3.5 text-[#5D9668]" />
                  Otomatis cetak 1 struk thermal gabungan
                </span>
              </label>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSettleBillMode(null)}
                className="rounded-xl border border-[#DCE7DD] bg-white py-3 text-xs font-bold"
              >
                Batal
              </button>
              <button
                disabled={
                  busy ||
                  (settleBillMode === "cash" &&
                    settleCashTendered < tableBill.net_unpaid_total)
                }
                onClick={handleSettleCombinedBill}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EE6C4D] py-3 text-xs font-extrabold text-white shadow-sm hover:bg-[#DC5A3B] disabled:opacity-50"
              >
                <Receipt className="h-4 w-4" />
                {busy
                  ? "Memproses..."
                  : settleBillMode === "cash" || tableBill.net_unpaid_total === 0
                  ? "Lunasi & Cetak Struk"
                  : "Buat QRIS Gabungan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3C: MANAGER/OWNER PIN GUARD FOR FORCE-CLOSING UNPAID TABLE */}
      {confirmForceClose && tableBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/70 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#EE6C4D] bg-[#FDFCF6] p-5 shadow-2xl sm:p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FCE4E4] text-[#DC2626]">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <span className="inline-block rounded-full bg-[#FCE4E4] px-2.5 py-0.5 text-[10px] font-extrabold text-[#DC2626]">
                  Proteksi Kebocoran Kas • Audit Log Aktif
                </span>
                <h3 className="font-display mt-1 text-lg font-extrabold text-[#1F3A2B]">
                  Wajib Otorisasi PIN Manager / Owner
                </h3>
                <p className="mt-1 text-xs text-[#5C7265]">
                  Meja <strong>{tableBill.table.label}</strong> masih memiliki{" "}
                  <strong>{tableBill.unpaid_orders_count} order</strong> belum lunas senilai{" "}
                  <strong className="text-[#DC2626]">
                    {formatRp(tableBill.net_unpaid_total)}
                  </strong>
                  . Untuk paksa mengosongkan meja tanpa pelunasan, masukkan PIN Manager atau Owner.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <label className="block font-bold">
                PIN Otorisasi Manager / Owner
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Masukkan PIN otorisasi..."
                  value={managerPinInput}
                  onChange={(e) => setManagerPinInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3.5 py-2.5 text-center font-mono text-lg font-extrabold tracking-[0.4em]"
                />
              </label>

              <label className="block font-bold">
                Alasan Penutupan Paksa (Tercatat di Audit Log)
                <input
                  type="text"
                  placeholder="Contoh: Tamu pindah meja / pesanan dibatalkan..."
                  value={forceCloseReason}
                  onChange={(e) => setForceCloseReason(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-semibold"
                />
              </label>

              <label className="flex items-center gap-2 rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold">
                <input
                  type="checkbox"
                  checked={forceCloseMarkCleaning}
                  onChange={(e) => setForceCloseMarkCleaning(e.target.checked)}
                  className="h-4 w-4 accent-[#EA580C]"
                />
                <span>Tandai meja &ldquo;Perlu Dibersihkan&rdquo; dulu (Oranye)</span>
              </label>

              {forceCloseError && (
                <div className="rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] px-3 py-2 text-[11px] font-bold text-[#DC2626]">
                  ❌ {forceCloseError}
                </div>
              )}
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                onClick={() => setConfirmForceClose(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2 text-xs font-bold"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  setConfirmForceClose(false);
                  openSettleCombinedModal("cash");
                }}
                className="rounded-xl bg-[#5D9668] px-4 py-2 text-xs font-extrabold text-white"
              >
                Bayar Bill Dulu
              </button>
              <button
                disabled={busy || managerPinInput.trim().length < 4}
                onClick={() => handleCloseTableSession(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-40"
              >
                <Lock className="h-3.5 w-3.5" />
                Otorisasi &amp; Kosongkan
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
          onPaid={async () => {
            const paidOrder = { ...activeQris.order, payment_status: "paid" as const };
            const isCombined = Boolean(activeQris.isCombinedSettle);
            const sessToClose = activeQris.sessionIdToClose;
            const markClean = Boolean(activeQris.markCleaningOnClose);

            let closedNow = false;
            if (isCombined && sessToClose) {
              try {
                await authFetch(`/table-sessions/${sessToClose}/close`, {
                  method: "POST",
                  body: JSON.stringify({ mark_cleaning: markClean }),
                });
                closedNow = true;
              } catch {
                // ignore
              }
            }

            const nextReceipt: ThermalReceiptData = {
              order: paidOrder,
              cashierName: staffName || shift?.cashier_name || "Kasir",
              paymentMethod: "QRIS DINAMIS",
              cashReceived: paidOrder.grand_total,
              autoPrint: autoPrintReceipt,
            };
            setActiveQris(null);
            const msg = isCombined
              ? closedNow
                ? markClean
                  ? `✅ QRIS Gabungan ${paidOrder.order_number} LUNAS! Meja ditandai "Perlu Dibersihkan".`
                  : `✅ QRIS Gabungan ${paidOrder.order_number} LUNAS & meja otomatis dikosongkan!`
                : `✅ QRIS Gabungan ${paidOrder.order_number} LUNAS!`
              : `✅ QRIS ${paidOrder.order_number} LUNAS & masuk KDS!`;
            void triggerPostPaymentPrint(nextReceipt, msg);
            if (closedNow) {
              setSelectedTableId("");
              setTableBill(null);
            } else if (selectedTableId) {
              await loadTableBill(selectedTableId);
            }
            await loadPosData();
          }}
        />
      )}

      {/* Tablet & Smartphone Sticky Bottom Bar — 1-Tap Switch Table + Slide-Up Cart Drawer */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-[#477A52] bg-[#5D9668] px-3 py-2.5 text-white shadow-2xl lg:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#E5F3E7]">
              {needsTable && (
                <button
                  type="button"
                  onClick={() => setTablePickerOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2 py-0.5 font-extrabold text-white active:scale-95"
                >
                  <MapPin className="h-3 w-3 text-[#FEF5D4]" />
                  {selectedTable?.label || "Pilih Meja"}
                </button>
              )}
              {!needsTable && <span>Take Away</span>}
              <span>•</span>
              <span className="truncate">
                {cart.length > 0
                  ? `${cart.reduce((s, c) => s + c.quantity, 0)} item`
                  : tableBill && tableBill.unpaid_total > 0
                  ? `Open Bill (${tableBill.unpaid_orders_count})`
                  : "0 item"}
              </span>
            </div>
            <p className="tabular-nums mt-0.5 text-base font-extrabold leading-tight">
              {cart.length > 0
                ? formatRp(grandTotal)
                : tableBill && tableBill.net_unpaid_total > 0
                ? formatRp(tableBill.net_unpaid_total)
                : formatRp(0)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (cart.length === 0 && tableBill && tableBill.unpaid_orders_count > 0) {
                setRightPanelTab("bill");
              } else {
                setRightPanelTab("cart");
              }
              setMobileCartOpen(true);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-3 text-xs font-extrabold text-white shadow-md active:scale-95"
          >
            <ShoppingBag className="h-4 w-4" />
            {cart.length === 0 && tableBill && tableBill.unpaid_total > 0
              ? "Bayar Bill"
              : `Keranjang (${cart.reduce((s, c) => s + c.quantity, 0)})`}
          </button>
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
