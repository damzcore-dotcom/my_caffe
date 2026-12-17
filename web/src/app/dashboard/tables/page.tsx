"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Plus,
  QrCode,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { apiFetch, BRANCH_KEMANG_ID, formatRp, formatTimeWib } from "@/lib/api";
import type { Booking, CafeTable, TableStatus } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

const STATUS_META: Record<
  TableStatus,
  { label: string; bg: string; border: string; dot: string; text: string }
> = {
  available: {
    label: "Kosong",
    bg: "bg-[#E5F3E7] hover:bg-[#D5ECDA]",
    border: "border-[#5D9668]",
    dot: "bg-[#2F855A]",
    text: "text-[#2F855A]",
  },
  occupied: {
    label: "Terisi",
    bg: "bg-[#FCE4E4] hover:bg-[#F9D2D2]",
    border: "border-[#EE6C4D]",
    dot: "bg-[#DC2626]",
    text: "text-[#DC2626]",
  },
  reserved: {
    label: "Reservasi",
    bg: "bg-[#FEF5D4] hover:bg-[#FDEBA8]",
    border: "border-[#F59E0B]",
    dot: "bg-[#D97706]",
    text: "text-[#B45309]",
  },
  preorder_ready: {
    label: "Pre-Order Siap",
    bg: "bg-[#E3F0FB] hover:bg-[#CEE5F8]",
    border: "border-[#3B82F6]",
    dot: "bg-[#2563EB]",
    text: "text-[#1D4ED8]",
  },
};

export default function TablesAndBookingsPage() {
  return (
    <StaffGuard
      allowedRoles={["branch_manager", "cashier", "owner"]}
      areaName="Manajemen Meja & Booking"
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
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selectedFloor, setSelectedFloor] = useState("Area Joglo Utama & Indoor");
  const [bookingFilter, setBookingFilter] = useState("all");
  const [selectedTable, setSelectedTable] = useState<CafeTable | null>(null);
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

  const loadData = useCallback(async () => {
    try {
      const [tRes, bRes] = await Promise.all([
        apiFetch<CafeTable[]>(`/branches/${BRANCH_KEMANG_ID}/tables`),
        apiFetch<Booking[]>(`/branches/${BRANCH_KEMANG_ID}/bookings`),
      ]);
      setTables(tRes);
      setBookings(bRes);
      if (tRes.length > 0 && !formTableId) setFormTableId(tRes[0].id);
    } catch {
      // ignore
    }
  }, [formTableId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const floors = useMemo(() => {
    const set = Array.from(new Set(tables.map((t) => t.floor)));
    return set.length > 0 ? set : ["Area Joglo Utama & Indoor", "Taman Outdoor & Gazebo"];
  }, [tables]);

  const floorTables = useMemo(
    () => tables.filter((t) => t.floor === selectedFloor),
    [tables, selectedFloor]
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

  async function handleCheckIn(bookingId: string) {
    try {
      const res = await apiFetch<{ table_session: { session_pin: string; table_label: string } }>(
        `/bookings/${bookingId}/check-in`,
        { method: "POST" }
      );
      setNotice({
        type: "ok",
        text: `Check-In berhasil! Sesi ${res.table_session.table_label} dibuka (PIN ${res.table_session.session_pin}).`,
      });
      setSelectedTable(null);
      await loadData();
    } catch (e) {
      setNotice({ type: "err", text: e instanceof Error ? e.message : "Gagal check-in" });
    }
  }

  async function handleCancelBooking(bookingId: string) {
    try {
      await apiFetch(`/bookings/${bookingId}/cancel`, { method: "POST" });
      setNotice({ type: "ok", text: "Booking dibatalkan & meja dilepaskan." });
      setSelectedTable(null);
      await loadData();
    } catch (e) {
      setNotice({ type: "err", text: e instanceof Error ? e.message : "Gagal batal" });
    }
  }

  async function handleOpenQuickSession(table: CafeTable) {
    try {
      const sess = await apiFetch<{ session_pin: string }>("/table-sessions", {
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
      setSelectedTable(null);
      await loadData();
    } catch (e) {
      setNotice({ type: "err", text: e instanceof Error ? e.message : "Gagal buka sesi" });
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
      title="Manajemen Meja & Booking"
      subtitle="Denah interaktif pastel, check-in tamu, buka sesi PIN QR, dan anti-tabrakan slot."
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          {floors.map((floor) => (
            <button
              key={floor}
              onClick={() => setSelectedFloor(floor)}
              className={`rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                selectedFloor === floor
                  ? "border-[#5D9668] bg-[#5D9668] text-white"
                  : "border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B]"
              }`}
            >
              {floor}
            </button>
          ))}
          <button
            onClick={() => setNewBookingOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-2 text-xs font-bold text-white hover:bg-[#DC5A3B]"
          >
            <Plus className="h-4 w-4" />
            Tambah Booking
          </button>
        </div>
      }
    >
      {notice && (
        <div
          className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-bold ${
            notice.type === "ok"
              ? "border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B]"
              : "border-[#F3BFC2] bg-[#FCE4E4] text-[#DC2626]"
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)}>✕</button>
        </div>
      )}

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

          <div className="mt-4 space-y-3">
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

        {/* Right: Floor Plan */}
        <section className="rounded-2xl border border-[#DCE7DD] bg-white p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE7DD] pb-4">
            <h2 className="font-display text-xl font-extrabold">
              Denah Meja — {selectedFloor}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
              {(Object.entries(STATUS_META) as [TableStatus, (typeof STATUS_META)[TableStatus]][]).map(
                ([k, meta]) => (
                  <span key={k} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
                    {meta.label}
                  </span>
                )
              )}
            </div>
          </div>

          <div className="mt-5 grid min-h-[380px] grid-cols-2 gap-4 rounded-2xl border-2 border-dashed border-[#B8DABF] bg-[#FDFCF6] p-5 sm:grid-cols-3 md:grid-cols-4">
            {floorTables.map((table) => {
              const meta = STATUS_META[table.status];
              const isSelected = selectedTable?.id === table.id;
              return (
                <button
                  key={table.id}
                  onClick={() => setSelectedTable(table)}
                  className={`flex flex-col items-center justify-center border-2 p-4 text-center transition ${
                    table.shape === "round" ? "aspect-square rounded-full" : "min-h-[135px] rounded-2xl"
                  } ${meta.bg} ${meta.border} ${
                    isSelected ? "scale-[1.03] ring-4 ring-[#EE6C4D]/40" : ""
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
                  <p className="font-display mt-2 text-lg font-extrabold">{table.label}</p>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-[#5C7265]">
                    <Users className="h-3.5 w-3.5" />
                    {table.capacity} Kursi
                  </p>
                  <span className={`mt-2 text-[11px] font-extrabold uppercase ${meta.text}`}>
                    {meta.label}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedTable && (
            <div className="mt-4 rounded-2xl border-2 border-[#5D9668] bg-[#E5F3E7] p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#477A52]">
                    Meja Terpilih • {selectedTable.code}
                  </p>
                  <h3 className="font-display text-2xl font-extrabold">
                    {selectedTable.label} ({selectedTable.capacity} Orang)
                  </h3>
                </div>
                <button onClick={() => setSelectedTable(null)}>
                  <X className="h-5 w-5 text-[#5C7265]" />
                </button>
              </div>

              {bookingForSelectedTable && (
                <div className="mt-3 rounded-xl bg-white p-3.5 text-xs">
                  <p className="font-extrabold">
                    Reservasi: {bookingForSelectedTable.customer_name} ({bookingForSelectedTable.booking_code})
                  </p>
                  <p className="mt-1 text-[#5C7265]">
                    {formatTimeWib(bookingForSelectedTable.start_time)} – {formatTimeWib(bookingForSelectedTable.end_time)}
                  </p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2.5">
                {bookingForSelectedTable && bookingForSelectedTable.status !== "checked_in" && (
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
          )}
        </section>
      </div>

      {newBookingOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/60 p-4">
          <form
            onSubmit={handleCreateBooking}
            className="w-full max-w-md rounded-2xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-6 shadow-2xl"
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
                      {t.label} (maks {t.capacity} org)
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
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
              <div className="grid grid-cols-3 gap-2">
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
