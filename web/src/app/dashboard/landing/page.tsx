"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/api";
import type { GalleryPhotoItem, LandingPageConfig } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

type EditorTab = "brand_promo" | "hero_booking" | "gallery" | "menu_story";

export default function AdminLandingCmsPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Editor Tampilan Landing Page"
    >
      {(session, logout) => (
        <AdminLandingCmsContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function AdminLandingCmsContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const [cfg, setCfg] = useState<LandingPageConfig | null>(null);
  const [tab, setTab] = useState<EditorTab>("brand_promo");
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [timeSlotsText, setTimeSlotsText] = useState("");

  const loadConfig = useCallback(async () => {
    try {
      const data = await authFetch<LandingPageConfig>("/admin/landing");
      setCfg(data);
      setTimeSlotsText(data.booking_widget_time_slots.join("\n"));
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat konfigurasi landing page",
      });
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  async function uploadImageFile(
    file: File,
    key: string,
    onSuccess: (url: string) => void
  ) {
    setUploadingKey(key);
    setNotice(null);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Gagal membaca file gambar"));
        reader.readAsDataURL(file);
      });

      const res = await authFetch<{ url: string }>("/admin/upload-image", {
        method: "POST",
        body: JSON.stringify({
          filename: file.name,
          data_base64: dataBase64,
        }),
      });
      onSuccess(res.url);
      setNotice({
        type: "ok",
        text: `Foto "${file.name}" berhasil diupload! Klik "Simpan Semua Perubahan" untuk mempublikasikan.`,
      });
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Upload foto gagal",
      });
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleSaveAll() {
    if (!cfg) return;
    setSaving(true);
    setNotice(null);
    try {
      const slots = timeSlotsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

      const payload: LandingPageConfig = {
        ...cfg,
        booking_widget_time_slots:
          slots.length > 0 ? slots : ["11:00 WIB", "16:00 WIB", "19:00 WIB"],
      };

      const saved = await authFetch<LandingPageConfig>("/admin/landing", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setCfg(saved);
      setTimeSlotsText(saved.booking_widget_time_slots.join("\n"));
      setNotice({
        type: "ok",
        text: "Seluruh tampilan Landing Page pembeli berhasil disimpan & langsung aktif!",
      });
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal menyimpan pengaturan landing page",
      });
    } finally {
      setSaving(false);
    }
  }

  function updateGalleryItem(
    index: number,
    patch: Partial<GalleryPhotoItem>
  ) {
    if (!cfg) return;
    const next = [...cfg.gallery_items];
    next[index] = { ...next[index], ...patch };
    setCfg({ ...cfg, gallery_items: next });
  }

  function moveGalleryItem(index: number, direction: -1 | 1) {
    if (!cfg) return;
    const target = index + direction;
    if (target < 0 || target >= cfg.gallery_items.length) return;
    const next = [...cfg.gallery_items];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    setCfg({ ...cfg, gallery_items: next });
  }

  function removeGalleryItem(index: number) {
    if (!cfg) return;
    setCfg({
      ...cfg,
      gallery_items: cfg.gallery_items.filter((_, i) => i !== index),
    });
  }

  function addGalleryItem() {
    if (!cfg) return;
    const themes: GalleryPhotoItem["color_theme"][] = [
      "mint",
      "butter",
      "sky",
      "pink",
    ];
    const nextItem: GalleryPhotoItem = {
      id: `gal-${Date.now()}`,
      src: "/images/pendopo/hero-pendopo.jpg",
      title: "Spot Baru Pendopo Coffee",
      tag: "Suasana Kafe",
      desc: "Deskripsi singkat sudut favorit pengunjung.",
      color_theme: themes[cfg.gallery_items.length % themes.length],
    };
    setCfg({ ...cfg, gallery_items: [...cfg.gallery_items, nextItem] });
  }

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Pengaturan Tampilan Landing Page Pembeli"
      subtitle="Atur banner promo atas, logo & brand, hero, foto galeri suasana, widget booking, judul menu, cerita kafe, hingga footer secara langsung."
      headerRight={
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#477A52]" />
            Lihat Landing Page
          </a>
          <button
            disabled={saving || !cfg}
            onClick={handleSaveAll}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#5D9668] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Menyimpan..." : "Simpan Perubahan"}
          </button>
        </div>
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
          <span className="inline-flex items-center gap-2">
            {notice.type === "ok" && <CheckCircle2 className="h-4 w-4 text-[#2F855A]" />}
            {notice.text}
          </span>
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

      {/* Clean Underline Section Tabs */}
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-[#DCE7DD]">
        {[
          { id: "brand_promo", label: "Banner Promo & Brand" },
          { id: "hero_booking", label: "Hero & Booking Cepat" },
          { id: "gallery", label: `Galeri Foto (${cfg?.gallery_items.length || 0})` },
          { id: "menu_story", label: "Menu, Cerita & Footer" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as EditorTab)}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
              tab === t.id
                ? "border-[#5D9668] text-[#1F3A2B]"
                : "border-transparent text-[#5C7265] hover:border-[#B8DABF] hover:text-[#1F3A2B]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!cfg ? (
        <div className="h-64 animate-pulse rounded-2xl bg-[#E5F3E7]/50" />
      ) : (
        <div className="space-y-6">
          {/* TAB 1: PROMO BAR & BRAND */}
          {tab === "brand_promo" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-[#DCE7DD] bg-white p-6 space-y-4">
                <h2 className="font-display text-lg font-extrabold">
                  Banner Promo Top Bar
                </h2>
                <label className="inline-flex items-center gap-2.5 text-xs font-bold">
                  <input
                    type="checkbox"
                    checked={cfg.promo_bar_enabled}
                    onChange={(e) =>
                      setCfg({ ...cfg, promo_bar_enabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#5D9668]"
                  />
                  Tampilkan Banner Promo di Paling Atas Landing Page
                </label>

                <label className="block text-xs font-bold">
                  Teks Banner Promo
                  <textarea
                    rows={3}
                    value={cfg.promo_bar_text}
                    onChange={(e) =>
                      setCfg({ ...cfg, promo_bar_text: e.target.value })
                    }
                    className="mt-1.5 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-xs"
                  />
                </label>

                <div className="rounded-xl bg-[#5D9668] px-4 py-2.5 text-center text-xs font-semibold text-white">
                  Preview: {cfg.promo_bar_enabled ? cfg.promo_bar_text : "(Banner disembunyikan)"}
                </div>
              </section>

              <section className="rounded-2xl border border-[#DCE7DD] bg-white p-6 space-y-4">
                <h2 className="font-display text-lg font-extrabold">
                  Identitas Brand &amp; Navbar
                </h2>
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <label className="font-bold">
                    Nama Kafe / Brand
                    <input
                      value={cfg.brand_name}
                      onChange={(e) => setCfg({ ...cfg, brand_name: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                    />
                  </label>
                  <label className="font-bold">
                    Tagline / Subjudul Navbar
                    <input
                      value={cfg.brand_subtitle}
                      onChange={(e) =>
                        setCfg({ ...cfg, brand_subtitle: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                    />
                  </label>
                </div>

                <label className="block text-xs font-bold">
                  Teks Tombol CTA Kanan Navbar
                  <input
                    value={cfg.navbar_cta_label}
                    onChange={(e) =>
                      setCfg({ ...cfg, navbar_cta_label: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                  />
                </label>

                <div className="space-y-2 text-xs">
                  <p className="font-bold">Logo Kafe (Upload atau URL, kosong = ikon kopi)</p>
                  <div className="flex flex-wrap items-center gap-3">
                    {cfg.logo_url && (
                      <img
                        src={cfg.logo_url}
                        alt="Logo preview"
                        className="h-12 w-12 rounded-full border-2 border-[#B8DABF] object-cover"
                      />
                    )}
                    <input
                      placeholder="https://... atau upload file di samping"
                      value={cfg.logo_url}
                      onChange={(e) => setCfg({ ...cfg, logo_url: e.target.value })}
                      className="min-w-[180px] flex-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#5D9668] px-3.5 py-2 font-bold text-white hover:bg-[#477A52]">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingKey === "logo" ? "Mengupload..." : "Upload Logo"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            uploadImageFile(f, "logo", (url) =>
                              setCfg((prev) => (prev ? { ...prev, logo_url: url } : prev))
                            );
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: HERO & FLOATING BOOKING WIDGET */}
          {tab === "hero_booking" && (
            <div className="grid gap-6 lg:grid-cols-12">
              <section className="rounded-2xl border border-[#DCE7DD] bg-white p-6 space-y-4 lg:col-span-7">
                <h2 className="font-display text-lg font-extrabold">
                  Bagian Hero Utama
                </h2>
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <label className="font-bold">
                    Badge Atas Hero
                    <input
                      value={cfg.hero_badge_text}
                      onChange={(e) =>
                        setCfg({ ...cfg, hero_badge_text: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                  <label className="font-bold">
                    Badge Rating (mis. 4.8 Google Reviews)
                    <input
                      value={cfg.hero_rating_text}
                      onChange={(e) =>
                        setCfg({ ...cfg, hero_rating_text: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                  <label className="font-bold">
                    Judul Hero (Bagian Utama)
                    <input
                      value={cfg.hero_title_line1}
                      onChange={(e) =>
                        setCfg({ ...cfg, hero_title_line1: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                  <label className="font-bold">
                    Kata Sorotan Hijau Matcha
                    <input
                      value={cfg.hero_title_highlight}
                      onChange={(e) =>
                        setCfg({ ...cfg, hero_title_highlight: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                </div>

                <label className="block text-xs font-bold">
                  Deskripsi Hero
                  <textarea
                    rows={3}
                    value={cfg.hero_description}
                    onChange={(e) =>
                      setCfg({ ...cfg, hero_description: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <label className="font-bold">
                    Tombol Utama (Coral)
                    <input
                      value={cfg.hero_primary_cta_label}
                      onChange={(e) =>
                        setCfg({ ...cfg, hero_primary_cta_label: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                  <label className="font-bold">
                    Tombol Sekunder (QR Menu)
                    <input
                      value={cfg.hero_secondary_cta_label}
                      onChange={(e) =>
                        setCfg({ ...cfg, hero_secondary_cta_label: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                </div>

                <div className="space-y-2 border-t border-[#DCE7DD] pt-4 text-xs">
                  <p className="font-bold">Foto Utama Hero</p>
                  <div className="overflow-hidden rounded-2xl border-2 border-[#B8DABF] bg-[#FDFCF6]">
                    <img
                      src={cfg.hero_image_url}
                      alt="Hero Preview"
                      className="h-44 w-full object-cover"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={cfg.hero_image_url}
                      onChange={(e) =>
                        setCfg({ ...cfg, hero_image_url: e.target.value })
                      }
                      className="flex-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#5D9668] px-4 py-2 font-bold text-white hover:bg-[#477A52]">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingKey === "hero" ? "Mengupload..." : "Upload Foto Hero"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            uploadImageFile(f, "hero", (url) =>
                              setCfg((prev) =>
                                prev ? { ...prev, hero_image_url: url } : prev
                              )
                            );
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-[#DCE7DD] bg-white p-6 space-y-4 lg:col-span-5">
                <h2 className="font-display text-lg font-extrabold">
                  Widget Booking Cepat (Pojok Kanan Bawah)
                </h2>
                <label className="inline-flex items-center gap-2 text-xs font-bold">
                  <input
                    type="checkbox"
                    checked={cfg.booking_widget_enabled}
                    onChange={(e) =>
                      setCfg({ ...cfg, booking_widget_enabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#5D9668]"
                  />
                  Tampilkan Tombol &amp; Widget Booking Cepat Melayang (Ikut Scroll)
                </label>

                <label className="block text-xs font-bold">
                  Judul Widget
                  <input
                    value={cfg.booking_widget_title}
                    onChange={(e) =>
                      setCfg({ ...cfg, booking_widget_title: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                  />
                </label>

                <label className="block text-xs font-bold">
                  Catatan Waktu Favorit
                  <input
                    value={cfg.booking_widget_favorite_note}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        booking_widget_favorite_note: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                  />
                </label>

                <label className="block text-xs font-bold">
                  Label Tombol Aksi
                  <input
                    value={cfg.booking_widget_cta_label}
                    onChange={(e) =>
                      setCfg({ ...cfg, booking_widget_cta_label: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                  />
                </label>

                <label className="block text-xs font-bold">
                  Pilihan Jam Booking (1 baris = 1 pilihan jam)
                  <textarea
                    rows={5}
                    value={timeSlotsText}
                    onChange={(e) => setTimeSlotsText(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-mono text-xs"
                  />
                </label>
              </section>
            </div>
          )}

          {/* TAB 3: GALLERY MANAGER */}
          {tab === "gallery" && (
            <div className="space-y-5">
              <section className="rounded-2xl border border-[#DCE7DD] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <label className="inline-flex items-center gap-2 text-xs font-extrabold">
                    <input
                      type="checkbox"
                      checked={cfg.gallery_enabled}
                      onChange={(e) =>
                        setCfg({ ...cfg, gallery_enabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-[#5D9668]"
                    />
                    Tampilkan Section Galeri Suasana di Landing Page
                  </label>
                  <button
                    onClick={addGalleryItem}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#5D9668] px-4 py-2 text-xs font-bold text-white hover:bg-[#477A52]"
                  >
                    <Plus className="h-4 w-4" />
                    Tambah Foto Galeri Baru
                  </button>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                  <label className="font-bold">
                    Badge Galeri
                    <input
                      value={cfg.gallery_badge}
                      onChange={(e) =>
                        setCfg({ ...cfg, gallery_badge: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                  <label className="font-bold">
                    Judul Section Galeri
                    <input
                      value={cfg.gallery_title}
                      onChange={(e) =>
                        setCfg({ ...cfg, gallery_title: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                  <label className="font-bold">
                    Akun Instagram
                    <input
                      value={cfg.instagram_handle}
                      onChange={(e) =>
                        setCfg({ ...cfg, instagram_handle: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                  <label className="font-bold">
                    Link Instagram
                    <input
                      value={cfg.instagram_url}
                      onChange={(e) =>
                        setCfg({ ...cfg, instagram_url: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                </div>
              </section>

              <div className="grid gap-5 md:grid-cols-2">
                {cfg.gallery_items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[#DCE7DD] bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#477A52]">
                        <ImageIcon className="h-4 w-4" />
                        Foto Galeri #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => moveGalleryItem(idx, -1)}
                          disabled={idx === 0}
                          className="rounded-lg border border-[#DCE7DD] p-1.5 text-[#1F3A2B] hover:bg-[#E5F3E7] disabled:opacity-30"
                          title="Geser ke atas"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => moveGalleryItem(idx, 1)}
                          disabled={idx === cfg.gallery_items.length - 1}
                          className="rounded-lg border border-[#DCE7DD] p-1.5 text-[#1F3A2B] hover:bg-[#E5F3E7] disabled:opacity-30"
                          title="Geser ke bawah"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => removeGalleryItem(idx)}
                          className="rounded-lg border border-[#F3BFC2] bg-[#FCE4E4] p-1.5 text-[#DC2626]"
                          title="Hapus foto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 grid gap-3 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <img
                          src={item.src}
                          alt={item.title}
                          className="h-36 w-full rounded-xl border border-[#DCE7DD] object-cover"
                        />
                        <label className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#5D9668] py-2 text-[11px] font-bold text-white hover:bg-[#477A52]">
                          <Upload className="h-3.5 w-3.5" />
                          {uploadingKey === item.id ? "Uploading..." : "Upload Foto"}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) {
                                uploadImageFile(f, item.id, (url) =>
                                  updateGalleryItem(idx, { src: url })
                                );
                              }
                            }}
                          />
                        </label>
                      </div>

                      <div className="space-y-2 text-xs sm:col-span-7">
                        <input
                          placeholder="Judul Foto"
                          value={item.title}
                          onChange={(e) =>
                            updateGalleryItem(idx, { title: e.target.value })
                          }
                          className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-bold"
                        />
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            placeholder="Label Tag"
                            value={item.tag}
                            onChange={(e) =>
                              updateGalleryItem(idx, { tag: e.target.value })
                            }
                            className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2"
                          />
                          <select
                            value={item.color_theme}
                            onChange={(e) =>
                              updateGalleryItem(idx, {
                                color_theme: e.target.value as GalleryPhotoItem["color_theme"],
                              })
                            }
                            className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 font-bold"
                          >
                            <option value="mint">Pastel Mint</option>
                            <option value="butter">Pastel Butter</option>
                            <option value="sky">Pastel Sky</option>
                            <option value="pink">Pastel Pink</option>
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          placeholder="Deskripsi singkat"
                          value={item.desc}
                          onChange={(e) =>
                            updateGalleryItem(idx, { desc: e.target.value })
                          }
                          className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-1.5"
                        />
                        <input
                          placeholder="URL Gambar"
                          value={item.src}
                          onChange={(e) =>
                            updateGalleryItem(idx, { src: e.target.value })
                          }
                          className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-1.5 font-mono text-[11px]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: MENU SECTION, STORY & FOOTER */}
          {tab === "menu_story" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-[#DCE7DD] bg-white p-6 space-y-4 text-xs">
                <h2 className="font-display text-lg font-extrabold">
                  Section Buku Menu &amp; Footer
                </h2>
                <label className="block font-bold">
                  Judul Section Menu
                  <input
                    value={cfg.menu_section_title}
                    onChange={(e) =>
                      setCfg({ ...cfg, menu_section_title: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                  />
                </label>
                <label className="block font-bold">
                  Subjudul Section Menu
                  <textarea
                    rows={2}
                    value={cfg.menu_section_subtitle}
                    onChange={(e) =>
                      setCfg({ ...cfg, menu_section_subtitle: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                  />
                </label>
                <label className="block font-bold">
                  Jumlah Kartu Menu Tampil Awal (4 – 50)
                  <input
                    type="number"
                    min={4}
                    max={50}
                    value={cfg.menu_default_limit}
                    onChange={(e) =>
                      setCfg({ ...cfg, menu_default_limit: Number(e.target.value) })
                    }
                    className="tabular-nums mt-1 w-32 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-bold"
                  />
                </label>

                <div className="border-t border-[#DCE7DD] pt-4 space-y-3">
                  <label className="inline-flex items-center gap-2 font-bold">
                    <input
                      type="checkbox"
                      checked={cfg.branches_section_enabled}
                      onChange={(e) =>
                        setCfg({
                          ...cfg,
                          branches_section_enabled: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-[#5D9668]"
                    />
                    Tampilkan Kartu Daftar Cabang di Bagian Bawah
                  </label>
                  <label className="block font-bold">
                    Teks Footer Copyright
                    <input
                      value={cfg.footer_copyright}
                      onChange={(e) =>
                        setCfg({ ...cfg, footer_copyright: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5"
                    />
                  </label>
                </div>
              </section>

              <section className="rounded-2xl border border-[#DCE7DD] bg-white p-6 space-y-4 text-xs">
                <h2 className="font-display text-lg font-extrabold">
                  Section Cerita / Kilas Kafe
                </h2>
                <label className="inline-flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={cfg.story_enabled}
                    onChange={(e) =>
                      setCfg({ ...cfg, story_enabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#5D9668]"
                  />
                  Tampilkan Section Cerita Kami
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="font-bold">
                    Badge Cerita
                    <input
                      value={cfg.story_badge}
                      onChange={(e) =>
                        setCfg({ ...cfg, story_badge: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                  <label className="font-bold">
                    Keterangan Foto Cerita
                    <input
                      value={cfg.story_image_caption}
                      onChange={(e) =>
                        setCfg({ ...cfg, story_image_caption: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                    />
                  </label>
                </div>

                <label className="block font-bold">
                  Judul Cerita
                  <input
                    value={cfg.story_title}
                    onChange={(e) =>
                      setCfg({ ...cfg, story_title: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                  />
                </label>

                <label className="block font-bold">
                  Isi Paragraf Cerita
                  <textarea
                    rows={4}
                    value={cfg.story_body}
                    onChange={(e) =>
                      setCfg({ ...cfg, story_body: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                  />
                </label>

                <div className="space-y-2">
                  <img
                    src={cfg.story_image_url}
                    alt="Preview Foto Cerita"
                    className="h-32 w-full rounded-xl border border-[#DCE7DD] object-cover"
                  />
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={cfg.story_image_url}
                      onChange={(e) =>
                        setCfg({ ...cfg, story_image_url: e.target.value })
                      }
                      className="min-w-[180px] flex-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-mono text-[11px]"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#5D9668] px-3.5 py-2 font-bold text-white hover:bg-[#477A52]">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingKey === "story" ? "Uploading..." : "Upload Foto"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            uploadImageFile(f, "story", (url) =>
                              setCfg((prev) =>
                                prev ? { ...prev, story_image_url: url } : prev
                              )
                            );
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
