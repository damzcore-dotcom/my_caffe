"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  MapPin,
  Mic,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { authFetch, formatRp } from "@/lib/api";
import type { CafeFacility, FacilityPackage } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

const FACILITY_PRESETS = [
  { label: "Karaoke", emoji: "🎤" },
  { label: "Billiard", emoji: "🎱" },
  { label: "Meeting Room", emoji: "💼" },
  { label: "VIP Room", emoji: "👑" },
  { label: "Gaming / PS5", emoji: "🎮" },
  { label: "Coworking Space", emoji: "💻" },
  { label: "Kids Playground", emoji: "🎠" },
  { label: "Photo Studio", emoji: "📸" },
];

export default function AdminFacilitiesPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Kelola Fasilitas Kafe & Karaoke"
    >
      {(session, logout) => (
        <AdminFacilitiesContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function AdminFacilitiesContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const [facilities, setFacilities] = useState<CafeFacility[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CafeFacility | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Form states
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Karaoke");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [basePrice, setBasePrice] = useState("75000");
  const [pricingUnit, setPricingUnit] = useState("per jam");
  const [capacityLabel, setCapacityLabel] = useState("6–10 Orang");
  const [operatingHours, setOperatingHours] = useState("11:00 – 22:00 WIB");
  const [locationArea, setLocationArea] = useState("Area VIP Lounge");
  const [imageUrl, setImageUrl] = useState("");
  const [highlights, setHighlights] = useState<string[]>([
    "AC Dingin & Ruangan Nyaman",
    "Bisa Pesan Makan & Minum di Ruangan",
  ]);
  const [packages, setPackages] = useState<FacilityPackage[]>([
    { name: "Reguler 1 Jam", duration_or_note: "60 Menit", price: 75000 },
  ]);
  const [isBookable, setIsBookable] = useState(true);
  const [showInMenu, setShowInMenu] = useState(true);
  const [isFeatured, setIsFeatured] = useState(true);
  const [isPublished, setIsPublished] = useState(true);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const loadFacilities = useCallback(async () => {
    try {
      const list = await authFetch<CafeFacility[]>("/admin/facilities");
      setFacilities(list);
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat daftar fasilitas",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFacilities();
  }, [loadFacilities]);

  function openCreate(presetCategory = "Karaoke") {
    setEditing(null);
    setName("");
    setCategory(presetCategory);
    setTagline("");
    setDescription("");
    setBasePrice("75000");
    setPricingUnit("per jam");
    setCapacityLabel("6–10 Orang");
    setOperatingHours("11:00 – 22:00 WIB");
    setLocationArea("Area VIP Lounge");
    setImageUrl(
      "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=900&q=80"
    );
    setHighlights([
      "AC Dingin & Ruangan Nyaman",
      "Bisa Pesan Makan & Minum Langsung di Ruangan",
    ]);
    setPackages([
      { name: "Reguler 1 Jam", duration_or_note: "60 Menit", price: 75000 },
      { name: "Paket Hemat 2 Jam", duration_or_note: "120 Menit", price: 135000 },
    ]);
    setIsBookable(true);
    setShowInMenu(true);
    setIsFeatured(true);
    setIsPublished(true);
    setModalOpen(true);
  }

  function openEdit(f: CafeFacility) {
    setEditing(f);
    setName(f.name);
    setCategory(f.category);
    setTagline(f.tagline);
    setDescription(f.description);
    setBasePrice(String(f.base_price));
    setPricingUnit(f.pricing_unit);
    setCapacityLabel(f.capacity_label);
    setOperatingHours(f.operating_hours);
    setLocationArea(f.location_area);
    setImageUrl(f.image_url);
    setHighlights(f.highlights.length > 0 ? [...f.highlights] : [""]);
    setPackages(
      f.packages.length > 0
        ? f.packages.map((p) => ({ ...p }))
        : [{ name: "Reguler 1 Jam", duration_or_note: "60 Menit", price: f.base_price }]
    );
    setIsBookable(f.is_bookable);
    setShowInMenu(f.show_in_menu);
    setIsFeatured(f.is_featured);
    setIsPublished(f.is_published);
    setModalOpen(true);
  }

  async function handleUploadPhoto(file: File) {
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Gagal membaca file foto"));
        reader.readAsDataURL(file);
      });
      const res = await authFetch<{ url: string }>("/admin/upload-image", {
        method: "POST",
        body: JSON.stringify({ filename: file.name, data_base64: dataUrl }),
      });
      setImageUrl(res.url);
      setNotice({ type: "ok", text: "Foto fasilitas berhasil diunggah!" });
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal upload foto",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        category: category.trim() || "Fasilitas",
        tagline: tagline.trim(),
        description: description.trim(),
        base_price: Math.max(0, Number(basePrice) || 0),
        pricing_unit: pricingUnit.trim() || "per jam",
        capacity_label: capacityLabel.trim(),
        operating_hours: operatingHours.trim(),
        location_area: locationArea.trim(),
        highlights: highlights.map((h) => h.trim()).filter(Boolean),
        packages: packages
          .filter((p) => p.name.trim())
          .map((p) => ({
            name: p.name.trim(),
            duration_or_note: p.duration_or_note.trim(),
            price: Math.max(0, Number(p.price) || 0),
          })),
        image_url: imageUrl.trim(),
        is_bookable: isBookable,
        show_in_menu: showInMenu,
        is_featured: isFeatured,
        is_published: isPublished,
      };

      if (editing) {
        await authFetch(`/admin/facilities/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setNotice({
          type: "ok",
          text: `Fasilitas "${payload.name}" diperbarui — otomatis tayang di Landing Page${
            payload.show_in_menu ? " & Menu Kasir (POS)" : ""
          }!`,
        });
      } else {
        await authFetch("/admin/facilities", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setNotice({
          type: "ok",
          text: `Fasilitas baru "${payload.name}" ditambahkan — langsung tampil di Landing Page${
            payload.show_in_menu ? " & Menu Kasir (POS)" : ""
          }!`,
        });
      }
      setModalOpen(false);
      await loadFacilities();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menyimpan fasilitas",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePublish(f: CafeFacility) {
    try {
      await authFetch(`/admin/facilities/${f.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_published: !f.is_published }),
      });
      setNotice({
        type: "ok",
        text: !f.is_published
          ? `"${f.name}" sekarang tayang di Landing Page.`
          : `"${f.name}" disembunyikan sementara dari Landing Page.`,
      });
      await loadFacilities();
    } catch {
      // ignore
    }
  }

  async function handleDelete(f: CafeFacility) {
    if (!window.confirm(`Hapus fasilitas "${f.name}" dari sistem?`)) return;
    try {
      await authFetch(`/admin/facilities/${f.id}`, { method: "DELETE" });
      setNotice({ type: "ok", text: `Fasilitas "${f.name}" berhasil dihapus.` });
      await loadFacilities();
    } catch {
      // ignore
    }
  }

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Kelola Fasilitas Kafe (Karaoke, Billiard, Meeting Room, dll.)"
      subtitle="Tambahkan fasilitas hiburan atau ruangan apa pun yang dimiliki kafe Anda — atur paket harga, tampilkan di Landing Page, dan sinkronkan ke Menu Kasir (POS)."
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/#fasilitas"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]"
          >
            <Eye className="h-3.5 w-3.5 text-[#477A52]" />
            Lihat di Website
          </Link>
          <button
            type="button"
            onClick={() => openCreate("Karaoke")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#DC5A3B]"
          >
            <Plus className="h-4 w-4" />
            Tambah Fasilitas Baru
          </button>
        </div>
      }
    >
      {/* Floating Confirmation Toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-2xl border-2 px-4 py-3.5 text-xs font-extrabold shadow-2xl ${
            notice.type === "ok"
              ? "border-[#5D9668] bg-[#1F3A2B] text-white"
              : "border-[#DC2626] bg-[#991B1B] text-white"
          }`}
        >
          {notice.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#86EFAC]" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#FEF5D4]" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[10px] uppercase tracking-wider text-[#FEF5D4]">
              {notice.type === "ok" ? "Tersimpan" : "Perhatian"}
            </p>
            <p className="mt-0.5 leading-snug text-white">{notice.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-lg p-1 text-white/80 hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Quick SaaS Template Bar: Easily add ANY facility type for any cafe */}
      <div className="mb-6 rounded-2xl border-2 border-[#B8DABF] bg-white p-4 shadow-2xs">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#477A52]">
          ✨ Tambah Cepat Berbagai Jenis Fasilitas Kafe (Multi-Kafe SaaS)
        </p>
        <p className="mt-0.5 text-xs text-[#5C7265]">
          Pilih jenis fasilitas di bawah untuk langsung menambahkan layanan baru ke Landing Page &amp; Menu Kasir:
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {FACILITY_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => openCreate(p.label)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#B8DABF] bg-[#E5F3E7]/70 px-3 py-1.5 text-xs font-extrabold text-[#1F3A2B] transition hover:bg-[#5D9668] hover:text-white"
            >
              <span>{p.emoji}</span>
              <span>+ {p.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Facilities Grid */}
      {loading ? (
        <div className="rounded-2xl border border-[#DCE7DD] bg-white p-10 text-center text-xs text-[#5C7265]">
          Memuat daftar fasilitas kafe...
        </div>
      ) : facilities.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-[#B8DABF] bg-white p-10 text-center">
          <Mic className="mx-auto h-10 w-10 text-[#5D9668]" />
          <h3 className="font-display mt-3 text-lg font-extrabold">
            Belum Ada Fasilitas Kafe Ditambahkan
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#5C7265]">
            Tambahkan Karaoke Room, Billiard, Ruang Meeting, atau fasilitas unggulan kafe Anda agar pelanggan bisa melihat paket harga dan booking langsung dari Landing Page.
          </p>
          <button
            type="button"
            onClick={() => openCreate("Karaoke")}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#DC5A3B]"
          >
            <Plus className="h-4 w-4" />
            Tambah Fasilitas Pertama
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {facilities.map((f) => (
            <div
              key={f.id}
              className={`flex flex-col overflow-hidden rounded-3xl border-2 bg-white shadow-xs transition ${
                f.is_published ? "border-[#B8DABF]" : "border-[#DCE7DD] opacity-75"
              }`}
            >
              <div className="relative h-48 w-full overflow-hidden bg-[#1F3A2B]">
                <img
                  src={f.image_url}
                  alt={f.name}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

                <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-[#FEF5D4] px-2.5 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                    {f.category}
                  </span>
                  {f.is_featured && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EE6C4D] px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                      <Sparkles className="h-2.5 w-2.5" />
                      Unggulan
                    </span>
                  )}
                  {f.show_in_menu && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#5D9668] px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                      <UtensilsCrossed className="h-2.5 w-2.5" />
                      Sinkron Menu POS
                    </span>
                  )}
                </div>

                <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display truncate text-lg font-extrabold text-white drop-shadow">
                      {f.name}
                    </h3>
                    {f.tagline && (
                      <p className="truncate text-[11px] font-semibold text-white/85">
                        {f.tagline}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 rounded-xl bg-[#EE6C4D] px-3 py-1.5 text-right text-white shadow">
                    <p className="tabular-nums text-xs font-extrabold">
                      {f.base_price === 0 ? "Gratis" : formatRp(f.base_price)}
                    </p>
                    <p className="text-[9px] font-bold text-white/90">{f.pricing_unit}</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-1 flex-col p-4 text-xs">
                <div className="flex flex-wrap gap-2 text-[11px] font-bold text-[#5C7265]">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-[#5D9668]" />
                    {f.capacity_label}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#5D9668]" />
                    {f.operating_hours}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[#5D9668]" />
                    {f.location_area}
                  </span>
                </div>

                {f.description && (
                  <p className="mt-2 line-clamp-2 text-xs text-[#5C7265]">
                    {f.description}
                  </p>
                )}

                {f.packages.length > 0 && (
                  <div className="mt-3 space-y-1 rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#477A52]">
                      Daftar Paket Harga ({f.packages.length})
                    </p>
                    {f.packages.map((p, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="font-bold text-[#1F3A2B]">
                          {p.name}{" "}
                          {p.duration_or_note && (
                            <span className="font-normal text-[#5C7265]">
                              • {p.duration_or_note}
                            </span>
                          )}
                        </span>
                        <span className="tabular-nums shrink-0 font-extrabold text-[#EE6C4D]">
                          {p.price === 0 ? "Gratis" : formatRp(p.price)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE7DD] pt-3">
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(f)}
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition ${
                      f.is_published
                        ? "bg-[#E5F3E7] text-[#2F855A] hover:bg-[#D5ECDA]"
                        : "bg-[#FEF5D4] text-[#92400E]"
                    }`}
                  >
                    {f.is_published ? (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        Tayang di Web
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        Disembunyikan
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(f)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3 py-1.5 text-[11px] font-extrabold text-[#1F3A2B] hover:bg-[#5D9668] hover:text-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(f)}
                      className="rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] p-1.5 text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                      aria-label="Hapus Fasilitas"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Facility Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/65 p-3 backdrop-blur-xs sm:p-4">
          <form
            onSubmit={handleSubmit}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-5 text-xs shadow-2xl sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#1F3A2B]">
                  {editing ? `Edit Fasilitas: ${editing.name}` : "Tambah Fasilitas Kafe Baru"}
                </h3>
                <p className="text-[11px] text-[#5C7265]">
                  Bisa untuk Karaoke, Billiard, Ruang Meeting, VIP Room, Game Corner, dll.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#5C7265] hover:bg-[#E5F3E7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block font-bold">
                  Nama Fasilitas / Ruangan *
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Mis. VIP Karaoke Room / Meja Billiard 9-Ball / Ruang Meeting"
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                  />
                </label>

                <label className="block font-bold">
                  Kategori Fasilitas (bebas ketik) *
                  <input
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Karaoke / Billiard / Meeting Room / VIP Room..."
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                  />
                </label>
              </div>

              <label className="block font-bold">
                Tagline Singkat
                <input
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Mis. Ruang Karaoke Privat Kedap Suara • Sound Pro"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>

              <label className="block font-bold">
                Deskripsi Lengkap
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Jelaskan suasana, perlengkapan, dan aturan pemakaian fasilitas ini..."
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-4">
                <label className="block font-bold sm:col-span-2">
                  Harga Mulai (Rp) — 0 jika Gratis
                  <input
                    type="number"
                    min={0}
                    required
                    value={basePrice}
                    onChange={(e) => setBasePrice(e.target.value)}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-extrabold"
                  />
                </label>
                <label className="block font-bold sm:col-span-2">
                  Satuan Tarif
                  <select
                    value={pricingUnit}
                    onChange={(e) => setPricingUnit(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
                  >
                    <option value="per jam">per jam</option>
                    <option value="per 2 jam">per 2 jam</option>
                    <option value="per sesi">per sesi</option>
                    <option value="per orang">per orang</option>
                    <option value="minimum order">minimum order</option>
                    <option value="gratis">gratis</option>
                  </select>
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block font-bold">
                  Kapasitas
                  <input
                    value={capacityLabel}
                    onChange={(e) => setCapacityLabel(e.target.value)}
                    placeholder="6–10 Orang"
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
                <label className="block font-bold">
                  Jam Operasional
                  <input
                    value={operatingHours}
                    onChange={(e) => setOperatingHours(e.target.value)}
                    placeholder="11:00 – 22:00 WIB"
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
                <label className="block font-bold">
                  Area / Lokasi Ruangan
                  <input
                    value={locationArea}
                    onChange={(e) => setLocationArea(e.target.value)}
                    placeholder="Lantai 1 Samping Joglo"
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
              </div>

              {/* Photo Upload */}
              <div className="rounded-2xl border border-[#DCE7DD] bg-white p-3.5">
                <p className="font-extrabold text-[#1F3A2B]">Foto Ruangan / Fasilitas</p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {imageUrl && (
                    <img
                      src={imageUrl}
                      alt="Preview"
                      className="h-16 w-24 rounded-xl border border-[#DCE7DD] object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <input
                      type="text"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://... atau upload langsung dari perangkat"
                      className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-[11px]"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#E5F3E7] px-3 py-1.5 text-[11px] font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]">
                      <Upload className="h-3.5 w-3.5 text-[#477A52]" />
                      {uploading ? "Mengunggah..." : "Upload Foto Ruangan (JPG/PNG/WebP)"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploading}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadPhoto(file);
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Dynamic Pricing Packages */}
              <div className="rounded-2xl border border-[#DCE7DD] bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-extrabold text-[#1F3A2B]">
                      Daftar Paket Harga (Opsional — tampil di Landing Page &amp; Varian Menu POS)
                    </p>
                    <p className="text-[10px] text-[#5C7265]">
                      Contoh: 1 Jam Rp75.000 • 2 Jam Hemat Rp135.000 • 3 Jam + Snack Rp245.000
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPackages((prev) => [
                        ...prev,
                        { name: "", duration_or_note: "", price: Number(basePrice) || 0 },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-[#5D9668] px-2.5 py-1.5 text-[10px] font-extrabold text-white hover:bg-[#477A52]"
                  >
                    <Plus className="h-3 w-3" />
                    Paket
                  </button>
                </div>

                <div className="mt-2.5 space-y-2">
                  {packages.map((pkg, idx) => (
                    <div key={idx} className="grid items-center gap-2 sm:grid-cols-12">
                      <input
                        type="text"
                        placeholder="Nama paket (mis. 2 Jam Hemat)"
                        value={pkg.name}
                        onChange={(e) =>
                          setPackages((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, name: e.target.value } : p
                            )
                          )
                        }
                        className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 sm:col-span-4"
                      />
                      <input
                        type="text"
                        placeholder="Keterangan (mis. 120 Menit + Snack)"
                        value={pkg.duration_or_note}
                        onChange={(e) =>
                          setPackages((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, duration_or_note: e.target.value } : p
                            )
                          )
                        }
                        className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 sm:col-span-4"
                      />
                      <input
                        type="number"
                        min={0}
                        placeholder="Harga Rp"
                        value={pkg.price}
                        onChange={(e) =>
                          setPackages((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, price: Number(e.target.value) } : p
                            )
                          )
                        }
                        className="tabular-nums rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 font-bold sm:col-span-3"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPackages((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-xl bg-[#FCE4E4] p-2 text-[#DC2626] hover:bg-[#DC2626] hover:text-white sm:col-span-1"
                        aria-label="Hapus paket"
                      >
                        <Trash2 className="mx-auto h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Room Highlights */}
              <div className="rounded-2xl border border-[#DCE7DD] bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-extrabold text-[#1F3A2B]">
                    Keunggulan &amp; Perlengkapan Fasilitas
                  </p>
                  <button
                    type="button"
                    onClick={() => setHighlights((prev) => [...prev, ""])}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-2.5 py-1 text-[10px] font-extrabold text-[#1F3A2B]"
                  >
                    <Plus className="h-3 w-3" />
                    Poin
                  </button>
                </div>
                <div className="mt-2 space-y-1.5">
                  {highlights.map((h, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={h}
                        onChange={(e) =>
                          setHighlights((prev) =>
                            prev.map((v, i) => (i === idx ? e.target.value : v))
                          )
                        }
                        placeholder="Contoh: Smart TV 65 inch + 2 Mic Wireless Pro"
                        className="flex-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-1.5"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setHighlights((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-lg p-1.5 text-[#5C7265] hover:bg-[#FCE4E4] hover:text-[#DC2626]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Toggles */}
              <div className="grid gap-2.5 rounded-2xl border border-[#B8DABF] bg-[#E5F3E7]/50 p-3.5 sm:grid-cols-2">
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="h-4 w-4 accent-[#5D9668]"
                  />
                  Tampilkan di Landing Page Pembeli
                </label>
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={showInMenu}
                    onChange={(e) => setShowInMenu(e.target.checked)}
                    className="h-4 w-4 accent-[#5D9668]"
                  />
                  Sinkronkan ke Daftar Menu &amp; Kasir (POS)
                </label>
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={isBookable}
                    onChange={(e) => setIsBookable(e.target.checked)}
                    className="h-4 w-4 accent-[#5D9668]"
                  />
                  Tampilkan Tombol Booking Online
                </label>
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                    className="h-4 w-4 accent-[#EE6C4D]"
                  />
                  Tandai sebagai Fasilitas Unggulan
                </label>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-[#DCE7DD] pt-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2.5 font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-5 py-2.5 font-extrabold text-white shadow-xs hover:bg-[#DC5A3B] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? "Menyimpan..." : "Simpan Fasilitas"}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
