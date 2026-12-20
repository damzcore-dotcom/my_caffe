"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Grid,
  Layers,
  LayoutGrid,
  Map as MapIcon,
  PencilRuler,
  Plus,
  QrCode,
  RotateCw,
  Save,
  Trash2,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { apiFetch, authFetch, BRANCH_KEMANG_ID, formatRp, formatTimeWib } from "@/lib/api";
import type {
  Booking,
  BranchFloorLayoutResponse,
  CafeTable,
  FloorLandmark,
  TableLiveSummary,
  TableShape,
  TableStatus,
} from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";
import {
  FloorPlanCanvas,
  OCCUPIED_PAID_STYLE,
  TABLE_STATUS_STYLE,
} from "@/components/FloorPlanCanvas";

const SHAPE_OPTIONS: { id: TableShape; label: string; w: number; h: number; cap: number }[] = [
  { id: "round", label: "Bundar (2 org)", w: 100, h: 100, cap: 2 },
  { id: "rect", label: "Persegi (4 org)", w: 124, h: 96, cap: 4 },
  { id: "booth", label: "Booth / Sofa (6 org)", w: 156, h: 104, cap: 6 },
  { id: "long", label: "Meja Panjang (8 org)", w: 184, h: 92, cap: 8 },
  { id: "gazebo", label: "Gazebo / VIP (10 org)", w: 196, h: 124, cap: 10 },
];

const LANDMARK_TEMPLATES = [
  { kind: "bar", label: "Coffee Bar & Kasir", w: 280, h: 58 },
  { kind: "kitchen", label: "Dapur & Pastry", w: 200, h: 58 },
  { kind: "entrance", label: "Pintu Masuk", w: 160, h: 44 },
  { kind: "garden", label: "Taman & Kolam", w: 180, h: 140 },
  { kind: "stage", label: "Panggung Akustik", w: 240, h: 72 },
  { kind: "restroom", label: "Toilet / Mushola", w: 120, h: 64 },
  { kind: "wall", label: "Sekat Dinding", w: 200, h: 24 },
];

export default function TablesAndBookingsPage() {
  return (
    <StaffGuard
      allowedRoles={["branch_manager", "cashier", "owner"]}
      areaName="Denah Meja, Layout Editor & Booking"
    >
      {(session, logout) => (
        <TablesAndBookingsContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function TablesAndBookingsContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const canDesign =
    session.user.role === "owner" ||
    session.user.role === "branch_manager" ||
    session.user.role === "super_admin";

  const [viewTab, setViewTab] = useState<"live" | "designer">("live");
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [landmarks, setLandmarks] = useState<FloorLandmark[]>([]);
  const [liveSummaries, setLiveSummaries] = useState<TableLiveSummary[]>([]);
  const [customFloors, setCustomFloors] = useState<string[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selectedFloor, setSelectedFloor] = useState("Area Joglo Utama & Indoor");
  const [bookingFilter, setBookingFilter] = useState("all");

  // Selection in Live / Designer mode
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);

  // Designer Studio controls
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [hasUnsavedLayout, setHasUnsavedLayout] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  const [newFloorName, setNewFloorName] = useState("");
  const [addingFloor, setAddingFloor] = useState(false);

  // Booking Modal
  const [newBookingOpen, setNewBookingOpen] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [formTableId, setFormTableId] = useState("");
  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("0812-");
  const [formGuests, setFormGuests] = useState(2);
  const [formStartOffsetHrs, setFormStartOffsetHrs] = useState(2);
  const [formDp, setFormDp] = useState(100000);
  const [formPreorder, setFormPreorder] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("mode") === "designer" && canDesign) {
        setViewTab("designer");
      }
    }
  }, [canDesign]);

  const loadData = useCallback(async () => {
    try {
      const [layoutRes, bRes] = await Promise.all([
        authFetch<BranchFloorLayoutResponse>(`/branches/${BRANCH_KEMANG_ID}/floor-layout`),
        authFetch<Booking[]>(`/branches/${BRANCH_KEMANG_ID}/bookings`),
      ]);
      setTables(layoutRes.tables);
      setLandmarks(layoutRes.landmarks);
      setLiveSummaries(layoutRes.live_summaries || []);
      setBookings(bRes);
      if (layoutRes.tables.length > 0 && !formTableId) {
        setFormTableId(layoutRes.tables[0].id);
      }
      if (layoutRes.floors.length > 0) {
        setSelectedFloor((prev) =>
          layoutRes.floors.includes(prev) ? prev : layoutRes.floors[0]
        );
      }
    } catch {
      // ignore
    }
  }, [formTableId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const floors = useMemo(() => {
    const merged = Array.from(
      new Set([
        ...tables.map((t) => t.floor),
        ...landmarks.map((l) => l.floor),
        ...customFloors,
      ])
    );
    return merged.length > 0 ? merged : ["Area Joglo Utama & Indoor", "Taman Outdoor & Gazebo"];
  }, [tables, landmarks, customFloors]);

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) || null,
    [tables, selectedTableId]
  );

  const selectedLandmark = useMemo(
    () => landmarks.find((l) => l.id === selectedLandmarkId) || null,
    [landmarks, selectedLandmarkId]
  );

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (bookingFilter === "upcoming")
        return b.status === "confirmed" || b.status === "pending_payment";
      if (bookingFilter === "checked_in") return b.status === "checked_in";
      if (bookingFilter === "done")
        return b.status === "completed" || b.status === "cancelled";
      return true;
    });
  }, [bookings, bookingFilter]);

  // --- LIVE OPERATIONS HANDLERS ---
  async function handleCheckIn(bookingId: string) {
    try {
      const res = await authFetch<{ table_session: { session_pin: string; table_label: string } }>(
        `/bookings/${bookingId}/check-in`,
        { method: "POST" }
      );
      setNotice({
        type: "ok",
        text: `Check-In berhasil! Sesi ${res.table_session.table_label} dibuka (PIN ${res.table_session.session_pin}).`,
      });
      setSelectedTableId(null);
      await loadData();
    } catch (e) {
      setNotice({ type: "err", text: e instanceof Error ? e.message : "Gagal check-in" });
    }
  }

  async function handleCancelBooking(bookingId: string) {
    try {
      await authFetch(`/bookings/${bookingId}/cancel`, { method: "POST" });
      setNotice({ type: "ok", text: "Booking dibatalkan & meja dilepaskan." });
      setSelectedTableId(null);
      await loadData();
    } catch (e) {
      setNotice({ type: "err", text: e instanceof Error ? e.message : "Gagal batal" });
    }
  }

  async function handleOpenQuickSession(table: CafeTable) {
    try {
      const sess = await authFetch<{ session_pin: string }>("/table-sessions", {
        method: "POST",
        body: JSON.stringify({
          branch_id: table.branch_id,
          table_id: table.id,
          guest_count: Math.min(2, table.capacity),
        }),
      });
      setNotice({
        type: "ok",
        text: `Sesi aktif ${table.label} dibuka! PIN tamu: ${sess.session_pin}`,
      });
      await loadData();
    } catch (e) {
      setNotice({ type: "err", text: e instanceof Error ? e.message : "Gagal buka sesi" });
    }
  }

  async function handleMarkTableClean(table: CafeTable) {
    try {
      await authFetch(`/branches/${table.branch_id}/tables/${table.id}/mark-clean`, {
        method: "POST",
      });
      setNotice({
        type: "ok",
        text: `Meja ${table.label} selesai dibersihkan dan kembali kosong.`,
      });
      setSelectedTableId(null);
      await loadData();
    } catch (e) {
      setNotice({ type: "err", text: e instanceof Error ? e.message : "Gagal menandai bersih" });
    }
  }

  async function handleReleaseOccupiedTable(
    table: CafeTable,
    summary: TableLiveSummary | undefined,
    markCleaning: boolean
  ) {
    if (!summary?.session_id) return;
    let managerPin: string | null = null;
    let reason: string | null = null;
    if (summary.net_unpaid_total > 0) {
      const pin = window.prompt(
        `Meja ${table.label} masih memiliki tagihan belum lunas Rp${summary.net_unpaid_total.toLocaleString("id-ID")}.\nMasukkan PIN otorisasi Manager atau Owner:`
      );
      if (!pin) return;
      managerPin = pin.trim();
      reason =
        window.prompt("Alasan penutupan paksa (akan dicatat di Audit Log):") ||
        "Ditutup dari Denah Live";
    }
    try {
      await authFetch(`/table-sessions/${summary.session_id}/close`, {
        method: "POST",
        body: JSON.stringify({
          mark_cleaning: markCleaning,
          manager_pin: managerPin,
          reason,
        }),
      });
      setNotice({
        type: "ok",
        text: markCleaning
          ? `Sesi ${table.label} ditutup — status meja kini "Perlu Dibersihkan".`
          : `Meja ${table.label} dikosongkan dan siap menerima tamu berikutnya.`,
      });
      setSelectedTableId(null);
      await loadData();
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal menutup sesi meja",
      });
    }
  }

  async function handleCreateBooking(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setNotice(null);
    try {
      const start = new Date(Date.now() + formStartOffsetHrs * 3600 * 1000).toISOString();
      const created = await apiFetch<Booking>("/bookings", {
        method: "POST",
        body: JSON.stringify({
          branch_id: BRANCH_KEMANG_ID,
          table_id: formTableId,
          customer_name: formName,
          customer_phone: formPhone,
          guest_count: formGuests,
          start_time: start,
          duration_minutes: 120,
          dp_amount: formDp,
          preorder_summary: formPreorder.trim() || null,
        }),
      });
      setNotice({
        type: "ok",
        text: `Booking ${created.booking_code} (${created.table_label}) tersimpan! Hold 10 menit aktif.`,
      });
      setNewBookingOpen(false);
      setFormName("");
      setFormPreorder("");
      await loadData();
    } catch (err) {
      setNotice({ type: "err", text: err instanceof Error ? err.message : "Gagal booking" });
    } finally {
      setSubmitting(false);
    }
  }

  // --- FLOOR PLAN DESIGNER STUDIO HANDLERS ---
  function handleMoveTable(tableId: string, x: number, y: number) {
    setTables((prev) =>
      prev.map((t) => (t.id === tableId ? { ...t, pos_x: x, pos_y: y } : t))
    );
    setHasUnsavedLayout(true);
  }

  function handleMoveLandmark(landmarkId: string, x: number, y: number) {
    setLandmarks((prev) =>
      prev.map((l) => (l.id === landmarkId ? { ...l, pos_x: x, pos_y: y } : l))
    );
    setHasUnsavedLayout(true);
  }

  function patchLocalTable(tableId: string, patch: Partial<CafeTable>) {
    setTables((prev) =>
      prev.map((t) => (t.id === tableId ? { ...t, ...patch } : t))
    );
    setHasUnsavedLayout(true);
  }

  function patchLocalLandmark(landmarkId: string, patch: Partial<FloorLandmark>) {
    setLandmarks((prev) =>
      prev.map((l) => (l.id === landmarkId ? { ...l, ...patch } : l))
    );
    setHasUnsavedLayout(true);
  }

  async function handleQuickAddTable(preset: (typeof SHAPE_OPTIONS)[number]) {
    const nextNum = tables.length + 1;
    const code = `T${String(nextNum).padStart(2, "0")}`;
    const label =
      preset.id === "gazebo"
        ? `Gazebo ${nextNum}`
        : preset.id === "booth"
        ? `Sofa ${nextNum}`
        : `Meja ${String(nextNum).padStart(2, "0")}`;

    const floorCount = tables.filter((t) => t.floor === selectedFloor).length;
    const posX = 60 + (floorCount % 4) * 180;
    const posY = 120 + Math.floor(floorCount / 4) * 140;

    try {
      const created = await apiFetch<CafeTable>(
        `/admin/branches/${BRANCH_KEMANG_ID}/tables`,
        {
          method: "POST",
          body: JSON.stringify({
            code,
            label,
            floor: selectedFloor,
            capacity: preset.cap,
            shape: preset.id,
            pos_x: Math.min(posX, 720),
            pos_y: Math.min(posY, 380),
            width: preset.w,
            height: preset.h,
            rotation: 0,
          }),
        }
      );
      setTables((prev) => [...prev, created]);
      setSelectedTableId(created.id);
      setSelectedLandmarkId(null);
      setNotice({
        type: "ok",
        text: `Meja "${created.label}" (${created.code}) ditambahkan ke ${selectedFloor}. Seret untuk atur posisinya.`,
      });
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal menambah meja",
      });
    }
  }

  async function handleDuplicateSelectedTable() {
    if (!selectedTable) return;
    const suffix = tables.length + 1;
    try {
      const created = await apiFetch<CafeTable>(
        `/admin/branches/${BRANCH_KEMANG_ID}/tables`,
        {
          method: "POST",
          body: JSON.stringify({
            code: `M${suffix}`,
            label: `${selectedTable.label} (Copy)`,
            floor: selectedTable.floor,
            capacity: selectedTable.capacity,
            shape: selectedTable.shape,
            pos_x: Math.min((selectedTable.pos_x || 80) + 40, 740),
            pos_y: Math.min((selectedTable.pos_y || 80) + 40, 380),
            width: selectedTable.width || 112,
            height: selectedTable.height || 96,
            rotation: selectedTable.rotation || 0,
          }),
        }
      );
      setTables((prev) => [...prev, created]);
      setSelectedTableId(created.id);
      setNotice({ type: "ok", text: `Meja diduplikasi menjadi ${created.label}.` });
    } catch (e) {
      setNotice({ type: "err", text: e instanceof Error ? e.message : "Gagal duplikat meja" });
    }
  }

  async function handleDeleteSelectedTable() {
    if (!selectedTable) return;
    try {
      await apiFetch(
        `/admin/branches/${BRANCH_KEMANG_ID}/tables/${selectedTable.id}`,
        { method: "DELETE" }
      );
      setTables((prev) => prev.filter((t) => t.id !== selectedTable.id));
      setSelectedTableId(null);
      setNotice({ type: "ok", text: `Meja "${selectedTable.label}" dihapus dari denah.` });
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal menghapus meja",
      });
    }
  }

  function handleAddLandmark(tpl: (typeof LANDMARK_TEMPLATES)[number]) {
    const newLm: FloorLandmark = {
      id:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `00000000-0000-4000-8000-${String(Date.now()).slice(-12)}`,
      branch_id: BRANCH_KEMANG_ID,
      floor: selectedFloor,
      kind: tpl.kind,
      label: tpl.label,
      pos_x: 100,
      pos_y: 80,
      width: tpl.w,
      height: tpl.h,
      rotation: 0,
    };
    setLandmarks((prev) => [...prev, newLm]);
    setSelectedLandmarkId(newLm.id);
    setSelectedTableId(null);
    setHasUnsavedLayout(true);
  }

  function handleDeleteSelectedLandmark() {
    if (!selectedLandmark) return;
    setLandmarks((prev) => prev.filter((l) => l.id !== selectedLandmark.id));
    setSelectedLandmarkId(null);
    setHasUnsavedLayout(true);
  }

  function handleAutoAlignFloor() {
    const floorTables = tables.filter((t) => t.floor === selectedFloor);
    const alignedMap = new Map<string, { x: number; y: number }>();
    const cols = 4;
    floorTables.forEach((t, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      alignedMap.set(t.id, {
        x: 60 + col * 200,
        y: 120 + row * 140,
      });
    });

    setTables((prev) =>
      prev.map((t) => {
        const pos = alignedMap.get(t.id);
        return pos ? { ...t, pos_x: pos.x, pos_y: pos.y, rotation: 0 } : t;
      })
    );
    setHasUnsavedLayout(true);
    setNotice({
      type: "ok",
      text: `Meja di zona "${selectedFloor}" dirapikan otomatis ke grid! Klik "Simpan Tata Letak" untuk menyimpan permanen.`,
    });
  }

  function handleCreateFloorZone(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newFloorName.trim();
    if (!cleaned) return;
    if (!floors.includes(cleaned)) {
      setCustomFloors((prev) => [...prev, cleaned]);
    }
    setSelectedFloor(cleaned);
    setNewFloorName("");
    setAddingFloor(false);
    setNotice({
      type: "ok",
      text: `Zona/Lantai baru "${cleaned}" siap didesain! Tambahkan meja atau dekorasi di kanvas.`,
    });
  }

  async function handleSaveFloorLayout() {
    setSavingLayout(true);
    setNotice(null);
    try {
      const res = await apiFetch<BranchFloorLayoutResponse>(
        `/admin/branches/${BRANCH_KEMANG_ID}/floor-layout`,
        {
          method: "PUT",
          body: JSON.stringify({
            tables: tables.map((t) => ({
              id: t.id,
              code: t.code,
              label: t.label,
              floor: t.floor,
              capacity: t.capacity,
              shape: t.shape,
              pos_x: t.pos_x,
              pos_y: t.pos_y,
              width: t.width || 112,
              height: t.height || 96,
              rotation: t.rotation || 0,
            })),
            landmarks: landmarks.map((l) => ({
              id: l.id,
              floor: l.floor,
              kind: l.kind,
              label: l.label,
              pos_x: l.pos_x,
              pos_y: l.pos_y,
              width: l.width,
              height: l.height,
              rotation: l.rotation || 0,
            })),
          }),
        }
      );
      setTables(res.tables);
      setLandmarks(res.landmarks);
      setHasUnsavedLayout(false);
      setNotice({
        type: "ok",
        text: "Tata letak denah meja dan elemen ruangan berhasil disimpan dan langsung aktif di POS.",
      });
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal menyimpan tata letak denah",
      });
    } finally {
      setSavingLayout(false);
    }
  }

  const bookingForSelectedTable = selectedTable
    ? bookings.find(
        (b) =>
          b.table_id === selectedTable.id &&
          (b.status === "confirmed" ||
            b.status === "pending_payment" ||
            b.status === "checked_in")
      )
    : null;

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Denah Meja, Layout Studio & Booking"
      subtitle="Desain peta ruangan drag-and-drop canggih (meja, bar, taman, multi-lantai) yang tersinkron langsung ke POS Kasir."
      headerRight={
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="flex w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] p-1 text-xs font-semibold sm:w-auto">
            <button
              onClick={() => setViewTab("live")}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition-colors sm:flex-none ${
                viewTab === "live"
                  ? "bg-[#5D9668] text-white"
                  : "text-[#5C7265] hover:text-[#1F3A2B]"
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Denah Live
            </button>
            {canDesign && (
              <button
                onClick={() => setViewTab("designer")}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition-colors sm:flex-none ${
                  viewTab === "designer"
                    ? "bg-[#5D9668] text-white"
                    : "text-[#5C7265] hover:text-[#1F3A2B]"
                }`}
              >
                <PencilRuler className="h-3.5 w-3.5" />
                Layout Meja
                {hasUnsavedLayout && (
                  <span className="h-2 w-2 rounded-full bg-[#FEF5D4]" />
                )}
              </button>
            )}
          </div>

          {viewTab === "live" ? (
            <button
              onClick={() => setNewBookingOpen(true)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#5D9668] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] sm:w-auto"
            >
              <Plus className="h-4 w-4" />
              Tambah Booking
            </button>
          ) : (
            <button
              disabled={savingLayout}
              onClick={handleSaveFloorLayout}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-xs transition ${
                hasUnsavedLayout
                  ? "bg-[#EE6C4D] hover:bg-[#DC5A3B] animate-pulse"
                  : "bg-[#5D9668] hover:bg-[#477A52]"
              }`}
            >
              <Save className="h-4 w-4" />
              {savingLayout ? "Menyimpan..." : "Simpan Tata Letak"}
            </button>
          )}
        </div>
      }
    >
      {notice && (
        <div
          className={`mb-4 flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-bold ${
            notice.type === "ok"
              ? "border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B]"
              : "border-[#F3BFC2] bg-[#FCE4E4] text-[#DC2626]"
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)}>✕</button>
        </div>
      )}

      {/* Floor / Zone Tabs Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DCE7DD] bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#5C7265]">
            <Layers className="h-3.5 w-3.5 text-[#5D9668]" />
            Zona / Lantai:
          </span>
          {floors.map((floor) => {
            const count = tables.filter((t) => t.floor === floor).length;
            return (
              <button
                key={floor}
                onClick={() => {
                  setSelectedFloor(floor);
                  setSelectedTableId(null);
                  setSelectedLandmarkId(null);
                }}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                  selectedFloor === floor
                    ? "border-[#5D9668] bg-[#5D9668] text-white"
                    : "border-[#B8DABF] bg-[#E5F3E7]/70 text-[#1F3A2B] hover:bg-[#E5F3E7]"
                }`}
              >
                {floor} ({count})
              </button>
            );
          })}
          {viewTab === "designer" && (
            <button
              onClick={() => setAddingFloor((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#EE6C4D] bg-[#FEF5D4]/60 px-3 py-1.5 text-xs font-extrabold text-[#B45309] hover:bg-[#FEF5D4]"
            >
              <Plus className="h-3.5 w-3.5" />
              Zona Baru
            </button>
          )}
        </div>

        {/* Zoom & Grid Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          {viewTab === "designer" && (
            <>
              <button
                onClick={() => setSnapToGrid((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                  snapToGrid
                    ? "border-[#5D9668] bg-[#E5F3E7] text-[#1F3A2B]"
                    : "border-[#DCE7DD] bg-white text-[#5C7265]"
                }`}
              >
                <Grid className="h-3.5 w-3.5" />
                Snap Grid {snapToGrid ? "ON" : "OFF"}
              </button>
              <button
                onClick={handleAutoAlignFloor}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-1.5 text-[11px] font-semibold text-[#1F3A2B] hover:bg-[#E5F3E7]"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[#477A52]" />
                Rapikan Grid
              </button>
            </>
          )}
          <div className="inline-flex items-center gap-1 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-1.5 py-1">
            <button
              onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
              className="rounded p-1 hover:bg-[#E5F3E7]"
              title="Perkecil Peta"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="tabular-nums min-w-[42px] text-center text-[11px]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom((z) => Math.min(1.25, Number((z + 0.1).toFixed(2))))}
              className="rounded p-1 hover:bg-[#E5F3E7]"
              title="Perbesar Peta"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {addingFloor && viewTab === "designer" && (
        <form
          onSubmit={handleCreateFloorZone}
          className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] p-3 text-xs"
        >
          <input
            type="text"
            required
            placeholder="Nama zona/lantai baru (mis. Lantai 2 Rooftop, Ruang VIP AC)..."
            value={newFloorName}
            onChange={(e) => setNewFloorName(e.target.value)}
            className="min-w-[180px] flex-1 rounded-lg border border-[#DCE7DD] bg-white px-3 py-2 font-semibold"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#5D9668] px-4 py-2 font-extrabold text-white"
          >
            Buat Zona
          </button>
          <button
            type="button"
            onClick={() => setAddingFloor(false)}
            className="rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
          >
            Batal
          </button>
        </form>
      )}

      {/* ==================== TAB 1: LIVE OPERATIONS & BOOKINGS ==================== */}
      {viewTab === "live" && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: Booking List */}
          <section className="rounded-2xl border border-[#DCE7DD] bg-white p-4 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">Booking Hari Ini</h2>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#5D9668]">
                <Calendar className="h-3.5 w-3.5" />
                {bookings.length}
              </span>
            </div>

            <div className="mt-3 flex gap-1 rounded-xl bg-[#FDFCF6] p-1 text-[11px] font-bold">
              {[
                { id: "all", label: "Semua" },
                { id: "upcoming", label: "Mendatang" },
                { id: "checked_in", label: "Check-In" },
                { id: "done", label: "Selesai" },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setBookingFilter(f.id)}
                  className={`flex-1 rounded-lg py-1.5 transition ${
                    bookingFilter === f.id
                      ? "bg-[#5D9668] text-white"
                      : "text-[#5C7265]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="mt-4 max-h-[540px] space-y-3 overflow-y-auto pr-1">
              {filteredBookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold">{b.customer_name}</p>
                      <p className="text-[11px] text-[#5C7265]">
                        {b.booking_code} • {b.table_label} • {b.guest_count} org
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        b.dp_paid
                          ? "bg-[#E5F3E7] text-[#2F855A]"
                          : "bg-[#FEF5D4] text-[#B45309]"
                      }`}
                    >
                      {b.dp_paid ? `DP ${formatRp(b.dp_amount)}` : `Hold ${formatRp(b.dp_amount)}`}
                    </span>
                  </div>

                  <p className="tabular-nums mt-2 flex items-center gap-1 text-[11px] font-bold text-[#477A52]">
                    <Clock className="h-3 w-3" />
                    {formatTimeWib(b.start_time)} – {formatTimeWib(b.end_time)}
                  </p>

                  {b.preorder_summary && (
                    <p className="mt-2 rounded-xl bg-[#E3F0FB] px-2.5 py-1.5 text-[11px] font-semibold text-[#1D4ED8]">
                      Pre-Order: {b.preorder_summary}
                    </p>
                  )}

                  {(b.status === "confirmed" || b.status === "pending_payment") && (
                    <div className="mt-3 flex gap-2">
                      <button
                        onClick={() => handleCheckIn(b.id)}
                        className="flex-1 rounded-xl bg-[#5D9668] py-2 text-xs font-bold text-white hover:bg-[#477A52]"
                      >
                        Check-In Tamu
                      </button>
                      <button
                        onClick={() => handleCancelBooking(b.id)}
                        className="rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] px-3 py-2 text-xs font-bold text-[#DC2626]"
                      >
                        Batal
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Right: Live Visual Floor Plan */}
          <section className="rounded-2xl border border-[#DCE7DD] bg-white p-4 lg:col-span-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE7DD] pb-3">
              <h2 className="font-display text-lg font-extrabold">
                Peta Ruangan Live — {selectedFloor}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                {(Object.entries(TABLE_STATUS_STYLE) as [
                  TableStatus,
                  (typeof TABLE_STATUS_STYLE)[TableStatus]
                ][]).map(([k, meta]) => (
                  <span key={k} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
                    {k === "occupied" ? "Belum Bayar" : meta.label}
                  </span>
                ))}
                <span className="inline-flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${OCCUPIED_PAID_STYLE.dot}`} />
                  {OCCUPIED_PAID_STYLE.label}
                </span>
              </div>
            </div>

            <FloorPlanCanvas
              tables={tables}
              landmarks={landmarks}
              liveSummaries={liveSummaries}
              floorName={selectedFloor}
              editable={false}
              zoom={zoom}
              selectedTableId={selectedTableId}
              onSelectTable={(t) => setSelectedTableId(t.id)}
              onClearSelection={() => setSelectedTableId(null)}
            />

            {selectedTable && (() => {
              const selectedSummary = liveSummaries.find(
                (s) => s.table_id === selectedTable.id
              );
              return (
              <div className="mt-4 rounded-2xl border border-[#5D9668] bg-[#E5F3E7]/50 p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-[#477A52]">
                      Meja Terpilih • {selectedTable.code}
                    </p>
                    <h3 className="font-display text-xl font-extrabold">
                      {selectedTable.label} ({selectedTable.capacity} Orang)
                    </h3>
                    {selectedTable.status === "occupied" && selectedSummary?.session_id && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold">
                        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[#1F3A2B]">
                          <Clock className="h-3 w-3 text-[#5D9668]" />
                          Duduk {selectedSummary.elapsed_minutes} menit
                        </span>
                        {selectedSummary.net_unpaid_total > 0 ? (
                          <span className="rounded-full bg-[#FCE4E4] px-2.5 py-0.5 text-[#DC2626]">
                            Belum Bayar: {formatRp(selectedSummary.net_unpaid_total)}
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#CCFBF1] px-2.5 py-0.5 text-[#0F766E]">
                            Terisi • Sudah Lunas (Tunggu Tamu Pulang)
                          </span>
                        )}
                        {selectedSummary.dp_credit > 0 && (
                          <span className="rounded-full bg-[#E3F0FB] px-2.5 py-0.5 text-[#1D4ED8]">
                            DP Web: {formatRp(selectedSummary.dp_credit)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <button onClick={() => setSelectedTableId(null)}>
                    <X className="h-5 w-5 text-[#5C7265]" />
                  </button>
                </div>

                {bookingForSelectedTable && (
                  <div className="mt-3 rounded-xl bg-white p-3 text-xs">
                    <p className="font-extrabold">
                      Reservasi: {bookingForSelectedTable.customer_name} (
                      {bookingForSelectedTable.booking_code})
                    </p>
                    <p className="mt-1 text-[#5C7265]">
                      {formatTimeWib(bookingForSelectedTable.start_time)} –{" "}
                      {formatTimeWib(bookingForSelectedTable.end_time)}
                    </p>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {selectedTable.status === "cleaning" && (
                    <button
                      onClick={() => handleMarkTableClean(selectedTable)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#5D9668] px-4 py-2 text-xs font-semibold text-white hover:bg-[#477A52]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Selesai Dibersihkan → Kosong
                    </button>
                  )}
                  {selectedTable.status === "occupied" && selectedSummary?.session_id && (
                    <>
                      <button
                        onClick={() =>
                          handleReleaseOccupiedTable(selectedTable, selectedSummary, true)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-white px-4 py-2 text-xs font-semibold text-[#1F3A2B] hover:bg-[#FDFCF6]"
                      >
                        <Clock className="h-4 w-4 text-[#477A52]" />
                        Tamu Pulang (Perlu Bersih)
                      </button>
                      <button
                        onClick={() =>
                          handleReleaseOccupiedTable(selectedTable, selectedSummary, false)
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#5D9668] px-4 py-2 text-xs font-bold text-white"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Kosongkan Langsung
                      </button>
                    </>
                  )}
                  {bookingForSelectedTable &&
                    bookingForSelectedTable.status !== "checked_in" && (
                      <button
                        onClick={() => handleCheckIn(bookingForSelectedTable.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-2 text-xs font-bold text-white"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Check-In Tamu
                      </button>
                    )}
                  {selectedTable.status === "available" && (
                    <button
                      onClick={() => handleOpenQuickSession(selectedTable)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#5D9668] px-4 py-2 text-xs font-bold text-white"
                    >
                      <QrCode className="h-4 w-4" />
                      Buka Sesi Meja &amp; Buat PIN
                    </button>
                  )}
                  <Link
                    href={`/m/purwakarta/${selectedTable.code}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#5D9668] bg-white px-4 py-2 text-xs font-bold text-[#1F3A2B]"
                  >
                    <QrCode className="h-4 w-4 text-[#5D9668]" />
                    Buka Halaman QR
                  </Link>
                  {bookingForSelectedTable && (
                    <button
                      onClick={() => handleCancelBooking(bookingForSelectedTable.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#FCE4E4] px-4 py-2 text-xs font-bold text-[#DC2626]"
                    >
                      <XCircle className="h-4 w-4" />
                      Batal
                    </button>
                  )}
                </div>
              </div>
              );
            })()}
          </section>
        </div>
      )}

      {/* ==================== TAB 2: FLOOR PLAN LAYOUT EDITOR STUDIO ==================== */}
      {viewTab === "designer" && canDesign && (
        <div className="space-y-4">
          {/* Quick Palette: Add Tables & Room Architecture Elements */}
          <div className="grid gap-3 rounded-2xl border border-[#DCE7DD] bg-white p-4 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-[#5D9668]">
                1. Tambah Meja ke Zona &ldquo;{selectedFloor}&rdquo;
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SHAPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => handleQuickAddTable(opt)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8DABF] bg-[#E5F3E7]/70 px-3 py-1.5 text-xs font-extrabold text-[#1F3A2B] transition hover:bg-[#5D9668] hover:text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-[#B45309]">
                2. Tambah Elemen Ruangan (Landmark)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {LANDMARK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.kind}
                    onClick={() => handleAddLandmark(tpl)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#F5DF98] bg-[#FEF5D4]/70 px-2.5 py-1.5 text-xs font-bold text-[#92400E] transition hover:bg-[#FEF5D4]"
                  >
                    <Plus className="h-3 w-3" />
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Interactive Drag & Drop Canvas */}
            <div className="lg:col-span-8">
              <FloorPlanCanvas
                tables={tables}
                landmarks={landmarks}
                floorName={selectedFloor}
                editable={true}
                snapToGrid={snapToGrid}
                zoom={zoom}
                selectedTableId={selectedTableId}
                selectedLandmarkId={selectedLandmarkId}
                onSelectTable={(t) => {
                  setSelectedTableId(t.id);
                  setSelectedLandmarkId(null);
                }}
                onSelectLandmark={(lm) => {
                  setSelectedLandmarkId(lm.id);
                  setSelectedTableId(null);
                }}
                onMoveTable={handleMoveTable}
                onMoveLandmark={handleMoveLandmark}
                onClearSelection={() => {
                  setSelectedTableId(null);
                  setSelectedLandmarkId(null);
                }}
              />
            </div>

            {/* Right Inspector Panel */}
            <aside className="rounded-2xl border border-[#DCE7DD] bg-white p-4 lg:col-span-4">
              {selectedTable ? (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-2.5">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#5D9668]">
                        Inspector Properti Meja
                      </p>
                      <h3 className="font-display text-lg font-extrabold text-[#1F3A2B]">
                        {selectedTable.label}
                      </h3>
                    </div>
                    <button
                      onClick={() => setSelectedTableId(null)}
                      className="rounded-lg p-1 text-[#5C7265] hover:bg-[#E5F3E7]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block font-bold">
                      Nama Meja
                      <input
                        value={selectedTable.label}
                        onChange={(e) =>
                          patchLocalTable(selectedTable.id, { label: e.target.value })
                        }
                        className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 font-bold"
                      />
                    </label>
                    <label className="block font-bold">
                      Kode QR Meja
                      <input
                        value={selectedTable.code}
                        onChange={(e) =>
                          patchLocalTable(selectedTable.id, {
                            code: e.target.value.toUpperCase(),
                          })
                        }
                        className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 font-mono font-bold uppercase"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block font-bold">
                      Bentuk Meja
                      <select
                        value={selectedTable.shape}
                        onChange={(e) =>
                          patchLocalTable(selectedTable.id, {
                            shape: e.target.value as TableShape,
                          })
                        }
                        className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 font-bold"
                      >
                        <option value="round">Bundar</option>
                        <option value="rect">Persegi</option>
                        <option value="booth">Booth / Sofa</option>
                        <option value="long">Meja Panjang</option>
                        <option value="gazebo">Gazebo / VIP</option>
                      </select>
                    </label>
                    <label className="block font-bold">
                      Kapasitas (Kursi)
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={selectedTable.capacity}
                        onChange={(e) =>
                          patchLocalTable(selectedTable.id, {
                            capacity: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 font-bold"
                      />
                    </label>
                  </div>

                  <label className="block font-bold">
                    Zona / Lantai
                    <select
                      value={selectedTable.floor}
                      onChange={(e) => {
                        patchLocalTable(selectedTable.id, { floor: e.target.value });
                        setSelectedFloor(e.target.value);
                      }}
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 font-bold"
                    >
                      {floors.map((fl) => (
                        <option key={fl} value={fl}>
                          {fl}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block font-bold">
                      Lebar ({selectedTable.width || 112}px)
                      <input
                        type="range"
                        min={76}
                        max={260}
                        step={4}
                        value={selectedTable.width || 112}
                        onChange={(e) =>
                          patchLocalTable(selectedTable.id, {
                            width: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full accent-[#5D9668]"
                      />
                    </label>
                    <label className="block font-bold">
                      Tinggi ({selectedTable.height || 96}px)
                      <input
                        type="range"
                        min={72}
                        max={200}
                        step={4}
                        value={selectedTable.height || 96}
                        onChange={(e) =>
                          patchLocalTable(selectedTable.id, {
                            height: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full accent-[#5D9668]"
                      />
                    </label>
                  </div>

                  <div>
                    <div className="flex items-center justify-between font-bold">
                      <span>Rotasi ({selectedTable.rotation || 0}°)</span>
                      <button
                        type="button"
                        onClick={() => patchLocalTable(selectedTable.id, { rotation: 0 })}
                        className="text-[10px] text-[#5D9668] underline"
                      >
                        Reset 0°
                      </button>
                    </div>
                    <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                      {[-45, -15, 15, 45].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() =>
                            patchLocalTable(selectedTable.id, {
                              rotation: (((selectedTable.rotation || 0) + deg) % 360 + 360) % 360,
                            })
                          }
                          className="inline-flex items-center justify-center gap-0.5 rounded-lg border border-[#B8DABF] bg-[#E5F3E7]/60 py-1.5 text-[11px] font-extrabold hover:bg-[#5D9668] hover:text-white"
                        >
                          <RotateCw className="h-3 w-3" />
                          {deg > 0 ? `+${deg}°` : `${deg}°`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-[#DCE7DD] pt-3">
                    <button
                      type="button"
                      onClick={handleDuplicateSelectedTable}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] py-2 font-extrabold text-[#1F3A2B] hover:bg-[#5D9668] hover:text-white"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Duplikat
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelectedTable}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] py-2 font-extrabold text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus Meja
                    </button>
                  </div>
                </div>
              ) : selectedLandmark ? (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-2.5">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#B45309]">
                        Inspector Elemen Ruangan
                      </p>
                      <h3 className="font-display text-lg font-extrabold text-[#1F3A2B]">
                        {selectedLandmark.label}
                      </h3>
                    </div>
                    <button
                      onClick={() => setSelectedLandmarkId(null)}
                      className="rounded-lg p-1 text-[#5C7265] hover:bg-[#E5F3E7]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <label className="block font-bold">
                    Label Elemen
                    <input
                      value={selectedLandmark.label}
                      onChange={(e) =>
                        patchLocalLandmark(selectedLandmark.id, { label: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 font-bold"
                    />
                  </label>

                  <label className="block font-bold">
                    Jenis Area
                    <select
                      value={selectedLandmark.kind}
                      onChange={(e) =>
                        patchLocalLandmark(selectedLandmark.id, { kind: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 font-bold"
                    >
                      <option value="bar">Coffee Bar &amp; Kasir</option>
                      <option value="kitchen">Dapur &amp; Pastry</option>
                      <option value="entrance">Pintu Masuk</option>
                      <option value="garden">Taman / Kolam</option>
                      <option value="stage">Panggung Akustik</option>
                      <option value="restroom">Toilet / Mushola</option>
                      <option value="wall">Sekat / Dinding</option>
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block font-bold">
                      Lebar ({selectedLandmark.width}px)
                      <input
                        type="range"
                        min={60}
                        max={480}
                        step={10}
                        value={selectedLandmark.width}
                        onChange={(e) =>
                          patchLocalLandmark(selectedLandmark.id, {
                            width: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full accent-[#5D9668]"
                      />
                    </label>
                    <label className="block font-bold">
                      Tinggi ({selectedLandmark.height}px)
                      <input
                        type="range"
                        min={24}
                        max={280}
                        step={8}
                        value={selectedLandmark.height}
                        onChange={(e) =>
                          patchLocalLandmark(selectedLandmark.id, {
                            height: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full accent-[#5D9668]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {[0, 45, 90].map((rot) => (
                      <button
                        key={rot}
                        type="button"
                        onClick={() =>
                          patchLocalLandmark(selectedLandmark.id, { rotation: rot })
                        }
                        className="rounded-lg border border-[#B8DABF] bg-[#E5F3E7]/60 py-1.5 text-[11px] font-extrabold"
                      >
                        Putar {rot}°
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleDeleteSelectedLandmark}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] py-2 font-extrabold text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Elemen
                  </button>
                </div>
              ) : (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center text-xs text-[#5C7265]">
                  <LayoutGrid className="h-10 w-10 text-[#B8DABF]" />
                  <p className="mt-3 font-extrabold text-[#1F3A2B]">
                    Klik Meja atau Elemen di Peta
                  </p>
                  <p className="mt-1 max-w-[230px] leading-relaxed">
                    Seret langsung untuk memindahkan posisi, atau klik item untuk mengubah nama, jumlah kursi, bentuk, ukuran, dan rotasi.
                  </p>
                  <button
                    onClick={handleSaveFloorLayout}
                    disabled={savingLayout}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#5D9668] px-4 py-2 font-extrabold text-white"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Simpan Tata Letak Denah
                  </button>
                </div>
              )}
            </aside>
          </div>
        </div>
      )}

      {/* Booking Modal */}
      {newBookingOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/60 p-4">
          <form
            onSubmit={handleCreateBooking}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
              <h3 className="font-display text-xl font-extrabold">Tambah Booking Baru</h3>
              <button type="button" onClick={() => setNewBookingOpen(false)}>
                <X className="h-5 w-5 text-[#5C7265]" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <label className="block font-bold">
                Pilih Meja
                <select
                  value={formTableId}
                  onChange={(e) => setFormTableId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                >
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} ({t.floor} • maks {t.capacity} org)
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block font-bold">
                  Nama Tamu
                  <input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
                <label className="block font-bold">
                  No. WhatsApp
                  <input
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="block font-bold">
                  Tamu
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={formGuests}
                    onChange={(e) => setFormGuests(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
                <label className="block font-bold">
                  +Jam
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={formStartOffsetHrs}
                    onChange={(e) => setFormStartOffsetHrs(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
                <label className="block font-bold">
                  DP (Rp)
                  <input
                    type="number"
                    step={25000}
                    value={formDp}
                    onChange={(e) => setFormDp(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
              </div>
              <label className="block font-bold">
                Pre-Order (Opsional)
                <input
                  value={formPreorder}
                  onChange={(e) => setFormPreorder(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewBookingOpen(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2 text-xs font-bold"
              >
                Batal
              </button>
              <button
                disabled={submitting}
                type="submit"
                className="rounded-xl bg-[#EE6C4D] px-5 py-2 text-xs font-bold text-white"
              >
                {submitting ? "Menyimpan..." : "Simpan Booking"}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
