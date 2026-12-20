"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  MapPin,
  Mic2,
  Music,
  Plus,
  Star,
  Ticket,
  Trash2,
  Tv,
  Upload,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/api";
import type { CafeEvent } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

const EVENT_CATEGORIES = [
  "Live Music",
  "Nobar Bola",
  "Workshop",
  "Komunitas",
  "Promo Spesial",
];

const QUICK_TEMPLATES = [
  {
    label: "Live Music Acoustic",
    category: "Live Music",
    title: "Live Music Acoustic Malam Minggu",
    event_date: "Sabtu, 27 Des 2026",
    event_time: "19:30 - 22:30 WIB",
    location_area: "Panggung Taman Outdoor & Gazebo",
    performer_or_host: "Acoustic Band Purwakarta",
    ticket_label: "Gratis Masuk • Min. Order Rp50.000",
    poster_url: "/images/pendopo/dusk-garden.jpg",
    description:
      "Nikmati suasana malam minggu yang hangat di bawah lampu taman Pendopo sambil diiringi live acoustic band favorit.",
  },
  {
    label: "Nobar Bola Layar Lebar",
    category: "Nobar Bola",
    title: "Nonton Bareng Big Match — Layar Lebar HD",
    event_date: "Minggu, 28 Des 2026",
    event_time: "20:00 WIB - Selesai",
    location_area: "Area Joglo Utama & Taman Outdoor",
    performer_or_host: "Giant Screen 150\" + Promo Platter Nobar",
    ticket_label: "Gratis • Booking Meja Lebih Awal!",
    poster_url: "/images/pendopo/hero-pendopo.jpg",
    description:
      "Dukung tim favoritmu bareng teman-teman di Pendopo Coffee! Tersedia layar lebar HD, audio jernih, dan paket camilan nobar.",
  },
  {
    label: "Workshop Manual Brew",
    category: "Workshop",
    title: "Kelas Seduh Kopi V60 & Coffee Cupping",
    event_date: "Sabtu, 3 Jan 2027",
    event_time: "10:00 - 12:30 WIB",
    location_area: "Coffee Bar Joglo Utama",
    performer_or_host: "Head Barista Pendopo Coffee",
    ticket_label: "HTM Rp75.000 (Free Beans 100g)",
    poster_url: "/images/pendopo/signature-table.jpg",
    description:
      "Belajar langsung cara menyeduh V60 yang nikmat, pengenalan karakter biji Arabika Nusantara, serta sesi cicip kopi bareng barista.",
  },
];

const EMPTY_FORM = {
  title: "",
  category: "Live Music",
  event_date: "",
  event_time: "19:00 - 22:00 WIB",
  location_area: "Panggung Taman Outdoor & Gazebo",
  performer_or_host: "",
  description: "",
  poster_url: "/images/pendopo/dusk-garden.jpg",
  ticket_label: "Gratis Masuk • Min. Order Rp50.000",
  is_featured: true,
  is_published: true,
};

export default function AdminEventsPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Kelola Event & Live Music"
    >
      {(session, logout) => (
        <AdminEventsContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function AdminEventsContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const [events, setEvents] = useState<CafeEvent[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadEvents = useCallback(async () => {
    try {
      const data = await authFetch<CafeEvent[]>("/admin/events");
      setEvents(data);
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat daftar event",
      });
    }
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  async function handleUploadPoster(file: File) {
    setUploading(true);
    setNotice(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await authFetch<{ url: string }>("/admin/upload-image", {
        method: "POST",
        body: JSON.stringify({ filename: file.name, data_base64: base64 }),
      });
      setForm((prev) => ({ ...prev, poster_url: res.url }));
      setNotice({ type: "ok", text: "Poster event berhasil diupload!" });
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal upload poster",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      if (editingId) {
        await authFetch(`/admin/events/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(form),
        });
        setNotice({
          type: "ok",
          text: `Event "${form.title}" diperbarui dan langsung sinkron ke Landing Page.`,
        });
      } else {
        await authFetch("/admin/events", {
          method: "POST",
          body: JSON.stringify(form),
        });
        setNotice({
          type: "ok",
          text: `Event baru "${form.title}" berhasil dibuat dan tampil di Landing Page.`,
        });
      }
      setEditingId(null);
      setForm(EMPTY_FORM);
      await loadEvents();
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal menyimpan event",
      });
    } finally {
      setSaving(false);
    }
  }

  function startEdit(ev: CafeEvent) {
    setEditingId(ev.id);
    setForm({
      title: ev.title,
      category: ev.category,
      event_date: ev.event_date,
      event_time: ev.event_time,
      location_area: ev.location_area,
      performer_or_host: ev.performer_or_host,
      description: ev.description,
      poster_url: ev.poster_url,
      ticket_label: ev.ticket_label,
      is_featured: ev.is_featured,
      is_published: ev.is_published,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleTogglePublish(ev: CafeEvent) {
    try {
      await authFetch(`/admin/events/${ev.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: ev.title,
          category: ev.category,
          event_date: ev.event_date,
          event_time: ev.event_time,
          location_area: ev.location_area,
          performer_or_host: ev.performer_or_host,
          description: ev.description,
          poster_url: ev.poster_url,
          ticket_label: ev.ticket_label,
          is_featured: ev.is_featured,
          is_published: !ev.is_published,
        }),
      });
      setNotice({
        type: "ok",
        text: !ev.is_published
          ? `Event "${ev.title}" kini TAYANG di Landing Page.`
          : `Event "${ev.title}" disembunyikan (Draft).`,
      });
      await loadEvents();
    } catch {
      // ignore
    }
  }

  async function handleDelete(ev: CafeEvent) {
    if (!window.confirm(`Hapus event "${ev.title}" secara permanen?`)) return;
    try {
      await authFetch(`/admin/events/${ev.id}`, { method: "DELETE" });
      if (editingId === ev.id) {
        setEditingId(null);
        setForm(EMPTY_FORM);
      }
      setNotice({ type: "ok", text: `Event "${ev.title}" berhasil dihapus.` });
      await loadEvents();
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal menghapus event",
      });
    }
  }

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Kelola Event, Live Music & Nobar"
      subtitle="Buat dan atur jadwal acara kafe (Live Music, Nobar Bola, Workshop Kopi) — langsung tampil di Landing Page & Layar Display TV."
      headerRight={
        <Link
          href="/#event"
          target="_blank"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#5D9668] px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#477A52]"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Lihat Section Event di Web
        </Link>
      }
    >
      {notice && (
        <div
          className={`mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
            notice.type === "ok"
              ? "border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B]"
              : "border-[#F3BFC2] bg-[#FCE4E4] text-[#DC2626]"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => setNotice(null)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT: Create / Edit Event Form */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#DCE7DD] bg-white p-5 lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEF5D4] text-[#B45309]">
                <Music className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-extrabold">
                  {editingId ? "Edit Event" : "Buat Event Baru"}
                </h2>
                <p className="text-[11px] text-[#5C7265]">
                  Live Music, Nonton Bareng Bola, Workshop, dll.
                </p>
              </div>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#FCE4E4] px-2.5 py-1 text-[11px] font-bold text-[#DC2626]"
              >
                <X className="h-3.5 w-3.5" />
                Batal Edit
              </button>
            )}
          </div>

          {/* Quick Templates */}
          {!editingId && (
            <div className="mt-3.5">
              <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#5D9668]">
                Template Cepat (1 Klik Isi Otomatis):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...EMPTY_FORM,
                        title: tpl.title,
                        category: tpl.category,
                        event_date: tpl.event_date,
                        event_time: tpl.event_time,
                        location_area: tpl.location_area,
                        performer_or_host: tpl.performer_or_host,
                        ticket_label: tpl.ticket_label,
                        poster_url: tpl.poster_url,
                        description: tpl.description,
                      })
                    }
                    className="rounded-full border border-[#B8DABF] bg-[#E5F3E7]/70 px-3 py-1 text-[11px] font-bold text-[#1F3A2B] hover:bg-[#5D9668] hover:text-white"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4 space-y-3 text-xs">
            <label className="block font-bold">
              Judul Event / Acara *
              <input
                required
                placeholder="Contoh: Live Music Acoustic / Nobar Big Match"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-bold"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block font-bold">
                Kategori Event
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-bold"
                >
                  {EVENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block font-bold">
                Info Tiket / Min. Order
                <input
                  placeholder="Gratis / HTM Rp50rb"
                  value={form.ticket_label}
                  onChange={(e) => setForm({ ...form, ticket_label: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-bold"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block font-bold">
                Tanggal / Hari *
                <input
                  required
                  placeholder="Sabtu, 27 Des 2026"
                  value={form.event_date}
                  onChange={(e) => setForm({ ...form, event_date: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                />
              </label>

              <label className="block font-bold">
                Jam Acara *
                <input
                  required
                  placeholder="19:00 - 22:30 WIB"
                  value={form.event_time}
                  onChange={(e) => setForm({ ...form, event_time: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block font-bold">
                Area / Zona Kafe
                <input
                  placeholder="Panggung Taman Outdoor"
                  value={form.location_area}
                  onChange={(e) => setForm({ ...form, location_area: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                />
              </label>

              <label className="block font-bold">
                Pengisi Acara / Highlight
                <input
                  placeholder="Nama Band / Giant Screen HD"
                  value={form.performer_or_host}
                  onChange={(e) =>
                    setForm({ ...form, performer_or_host: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                />
              </label>
            </div>

            <label className="block font-bold">
              Deskripsi Singkat
              <textarea
                rows={3}
                placeholder="Ceritakan keseruan event, promo snack/minuman, dan ajakan booking meja..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
              />
            </label>

            {/* Poster Upload + Preview */}
            <div className="rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">Foto / Poster Event</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#5D9668] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#477A52]">
                  <Upload className="h-3.5 w-3.5" />
                  {uploading ? "Mengupload..." : "Upload Poster"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadPoster(f);
                    }}
                  />
                </label>
              </div>
              {form.poster_url && (
                <img
                  src={form.poster_url}
                  alt="Preview Poster"
                  className="mt-2 h-32 w-full rounded-xl border border-[#B8DABF] object-cover"
                />
              )}
              <input
                type="text"
                placeholder="Atau tempel URL gambar poster..."
                value={form.poster_url}
                onChange={(e) => setForm({ ...form, poster_url: e.target.value })}
                className="mt-2 w-full rounded-lg border border-[#DCE7DD] bg-white px-2.5 py-1.5 text-[11px]"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex items-center gap-2 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-semibold">
                <input
                  type="checkbox"
                  checked={form.is_featured}
                  onChange={(e) => setForm({ ...form, is_featured: e.target.checked })}
                  className="h-4 w-4 accent-[#5D9668]"
                />
                <span>Event Utama (Pin)</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-semibold">
                <input
                  type="checkbox"
                  checked={form.is_published}
                  onChange={(e) => setForm({ ...form, is_published: e.target.checked })}
                  className="h-4 w-4 accent-[#5D9668]"
                />
                <span>Tayang di Web</span>
              </label>
            </div>

            <button
              disabled={saving}
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5D9668] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {saving
                ? "Menyimpan..."
                : editingId
                ? "Simpan Perubahan Event"
                : "Terbitkan Event ke Landing Page"}
            </button>
          </div>
        </form>

        {/* RIGHT: Active Events List */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-extrabold">
                Daftar Event Terdaftar ({events.length})
              </h2>
              <p className="text-xs text-[#5C7265]">
                Event berstatus &ldquo;Tayang&rdquo; otomatis tampil di Landing Page &amp; running text Display TV.
              </p>
            </div>
          </div>

          {events.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#DCE7DD] bg-white p-10 text-center text-xs text-[#5C7265]">
              <Music className="mx-auto h-8 w-8 text-[#5C7265]" strokeWidth={1.75} />
              <p className="mt-2 font-semibold text-[#1F3A2B]">Belum ada event dibuat.</p>
              <p className="mt-1">Gunakan form atau template cepat di kiri untuk membuat acara pertama.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {events.map((ev) => (
                <article
                  key={ev.id}
                  className={`flex flex-col gap-4 rounded-2xl border bg-white p-4 transition-colors sm:flex-row ${
                    ev.is_published
                      ? "border-[#DCE7DD]"
                      : "border-[#DCE7DD] opacity-70"
                  }`}
                >
                  <div className="relative h-40 w-full shrink-0 overflow-hidden rounded-2xl border border-[#DCE7DD] sm:h-auto sm:w-44">
                    <img
                      src={ev.poster_url}
                      alt={ev.title}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-[#1F3A2B]/85 px-2.5 py-0.5 text-[10px] font-extrabold text-white backdrop-blur-xs">
                      {ev.category === "Nobar Bola" ? (
                        <Tv className="h-3 w-3 text-[#FEF5D4]" />
                      ) : (
                        <Music className="h-3 w-3 text-[#FEF5D4]" />
                      )}
                      {ev.category}
                    </span>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {ev.is_featured && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FEF5D4] px-2 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                              <Star className="h-2.5 w-2.5 fill-[#F59E0B] text-[#F59E0B]" />
                              Utama
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              ev.is_published
                                ? "bg-[#E5F3E7] text-[#2F855A]"
                                : "bg-[#F1F5F9] text-[#64748B]"
                            }`}
                          >
                            {ev.is_published ? "● Tayang di Web" : "Draft (Tersembunyi)"}
                          </span>
                        </div>
                        <h3 className="font-display mt-1 text-lg font-extrabold text-[#1F3A2B]">
                          {ev.title}
                        </h3>
                      </div>
                    </div>

                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#5C7265]">
                      {ev.description}
                    </p>

                    <div className="mt-2.5 grid grid-cols-1 gap-1 text-[11px] font-bold text-[#477A52] sm:grid-cols-2">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        {ev.event_date}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        {ev.event_time}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        {ev.location_area}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Mic2 className="h-3.5 w-3.5 shrink-0" />
                        {ev.performer_or_host}
                      </span>
                    </div>

                    {ev.ticket_label && (
                      <div className="mt-2 inline-flex w-fit items-center gap-1 rounded-lg bg-[#FEF5D4]/80 px-2.5 py-1 text-[11px] font-extrabold text-[#92400E]">
                        <Ticket className="h-3.5 w-3.5" />
                        {ev.ticket_label}
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#DCE7DD] pt-3 text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => startEdit(ev)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3 py-1.5 text-[#1F3A2B] hover:bg-[#5D9668] hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePublish(ev)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-1.5 text-[#1F3A2B] hover:bg-[#FEF5D4]"
                      >
                        {ev.is_published ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" /> Sembunyikan
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5 text-[#2F855A]" /> Tayangkan
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(ev)}
                        className="ml-auto inline-flex items-center gap-1 rounded-xl bg-[#FCE4E4] px-3 py-1.5 text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
