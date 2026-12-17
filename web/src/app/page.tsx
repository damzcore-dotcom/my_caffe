"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Camera,
  ChevronDown,
  Clock,
  Coffee,
  Instagram,
  MapPin,
  Menu,
  QrCode,
  Sparkles,
  Star,
  X,
  Zap,
} from "lucide-react";
import {
  apiFetch,
  DEFAULT_BRANCH_SLUG,
  DEFAULT_CAFE_SLUG,
  formatRp,
} from "@/lib/api";
import type {
  Branch,
  GalleryPhotoItem,
  LandingPageConfig,
  PublicMenuItem,
} from "@/lib/types";

const PASTEL_CARD_THEMES = [
  "bg-[#E5F3E7] border-[#B8DABF]",
  "bg-[#FEF5D4] border-[#F5DF98]",
  "bg-[#E3F0FB] border-[#B7D5F0]",
  "bg-[#FCE4E4] border-[#F3BFC2]",
];

const GALLERY_THEME_MAP: Record<GalleryPhotoItem["color_theme"], string> = {
  mint: "border-[#B8DABF] bg-[#E5F3E7]",
  butter: "border-[#F5DF98] bg-[#FEF5D4]",
  sky: "border-[#B7D5F0] bg-[#E3F0FB]",
  pink: "border-[#F3BFC2] bg-[#FCE4E4]",
};

const FALLBACK_LANDING: LandingPageConfig = {
  tenant_id: "",
  promo_bar_enabled: true,
  promo_bar_text:
    "PROMO PENDOPO COFFEE PURWAKARTA: Kode BOTANI15 Diskon 15% QR Order & PENDOPO20K Happy Hour Sore!",
  brand_name: "Pendopo Coffee",
  brand_subtitle: "Purwakarta • #TimelessCoffee",
  logo_url: "",
  navbar_cta_label: "Pesan Meja Sekarang!",
  hero_badge_text: "Pendopo Coffee Purwakarta",
  hero_rating_text: "4.8 Google Reviews",
  hero_title_line1: "Ruang Joglo Asri & Kopi Spesialti di",
  hero_title_highlight: "Purwakarta!",
  hero_description:
    "Terinspirasi warisan pendopo Jawa terbuka di tengah taman hijau asri kawasan Sadang. Pesan menu resmi langsung dari meja via QR atau booking tempat favoritmu sekarang!",
  hero_primary_cta_label: "Booking Meja Taman / Joglo",
  hero_secondary_cta_label: "Pesan Menu via QR",
  hero_image_url: "/images/pendopo/hero-pendopo.jpg",
  booking_widget_enabled: true,
  booking_widget_title: "Booking Cepat",
  booking_widget_favorite_note: "Sore – Malam",
  booking_widget_cta_label: "Temukan Meja!",
  booking_widget_time_slots: [
    "11:00 WIB",
    "16:00 WIB (Golden Hour)",
    "18:30 WIB",
    "20:00 WIB",
  ],
  gallery_enabled: true,
  gallery_badge: "Galeri Suasana Purwakarta",
  gallery_title: "Asri di Siang Hari, Estetik & Hangat Saat Senja",
  instagram_handle: "@pendopo.coffee",
  instagram_url: "https://www.instagram.com/pendopo.coffee/",
  gallery_items: [
    {
      id: "gal-1",
      src: "/images/pendopo/hero-pendopo.jpg",
      title: "Pendopo Joglo & Taman Hijau",
      tag: "Area Utama & Outdoor",
      desc: "Perpaduan arsitektur Joglo Jawa terbuka di tengah taman tropis asri yang sejuk sepanjang hari.",
      color_theme: "mint",
    },
    {
      id: "gal-2",
      src: "/images/pendopo/dusk-garden.jpg",
      title: "Pesona Sore & Lampu Taman",
      tag: "Golden Hour Favorit",
      desc: "Waktu favorit pengunjung Purwakarta — lampu gantung temaram menghadirkan suasana hangat dan romantis.",
      color_theme: "butter",
    },
    {
      id: "gal-3",
      src: "/images/pendopo/interior-joglo.jpg",
      title: "Ruang Joglo Nyaman untuk WFC",
      tag: "Indoor & Semi-Outdoor",
      desc: "Ruang luas dengan ukiran kayu jati hangat, nyaman untuk WFC maupun kumpul keluarga.",
      color_theme: "sky",
    },
    {
      id: "gal-4",
      src: "/images/pendopo/signature-table.jpg",
      title: "Racikan Signature & Pastry Harian",
      tag: "109 Pilihan Menu",
      desc: "Dari Kopi Susu Warga, Matcha, Sate Maranggi Authentic hingga Pastry & Bakery panggang segar.",
      color_theme: "pink",
    },
  ],
  menu_section_title: "Buku Menu Resmi Pendopo Coffee",
  menu_section_subtitle:
    "Katalog lengkap langsung dari buku menu resmi — harga & stok sinkron real-time dengan POS dan QR Meja",
  menu_default_limit: 8,
  story_enabled: true,
  story_badge: "Kilas Pendopo Coffee",
  story_title: "Bukan Sekadar Bangunan, Tapi Tempat di Mana Hati Berkumpul",
  story_body:
    "Terinspirasi dari warisan arsitektur Jawa yang penuh makna, Pendopo Coffee merupakan ruang terbuka tak berbatas dinding tempat para tamu disambut dengan ketulusan.",
  story_image_url: "/images/pendopo/joglo-ceiling-real.jpg",
  story_image_caption:
    "Detail ukiran kayu jati asli Joglo Pendopo Coffee • #TimelessCoffee",
  branches_section_enabled: true,
  footer_copyright: "© 2026 Pendopo Coffee Purwakarta • #TimelessCoffee",
};

function shortBranchLabel(branchName: string, brandName: string): string {
  const cleaned = branchName
    .replace(new RegExp(`^${brandName}\\s*`, "i"), "")
    .replace(/^Pendopo Coffee\s*/i, "")
    .trim();
  return cleaned || branchName;
}

export default function PublicLandingPage() {
  const [landing, setLanding] = useState<LandingPageConfig>(FALLBACK_LANDING);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>(DEFAULT_BRANCH_SLUG);
  const [categories, setCategories] = useState<string[]>([]);
  const [menuItems, setMenuItems] = useState<PublicMenuItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("Favorit");
  const [showAllInCat, setShowAllInCat] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [quickBookOpen, setQuickBookOpen] = useState(false);

  const [bookingTime, setBookingTime] = useState("16:00 WIB (Golden Hour)");
  const [guestCount, setGuestCount] = useState(4);

  useEffect(() => {
    Promise.all([
      apiFetch<LandingPageConfig>(`/public/${DEFAULT_CAFE_SLUG}/landing`),
      apiFetch<{ branches: Branch[] }>(`/public/${DEFAULT_CAFE_SLUG}/branches`),
    ])
      .then(([landingRes, branchRes]) => {
        setLanding(landingRes);
        if (landingRes.booking_widget_time_slots.length > 0) {
          setBookingTime(landingRes.booking_widget_time_slots[0]);
        }
        setBranches(branchRes.branches);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ categories: string[]; items: PublicMenuItem[] }>(
      `/public/${DEFAULT_CAFE_SLUG}/${selectedSlug}/menu`
    )
      .then((res) => {
        setCategories(["Favorit", ...res.categories]);
        setMenuItems(res.items);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [selectedSlug]);

  const activeBranch =
    branches.find((b) => b.slug === selectedSlug) || branches[0];

  const limit = landing.menu_default_limit || 8;

  const displayedMenu = useMemo(() => {
    const list =
      selectedCategory === "Favorit"
        ? menuItems.filter((i) => i.is_best_seller)
        : menuItems.filter((i) => i.category === selectedCategory);
    return showAllInCat ? list : list.slice(0, limit);
  }, [menuItems, selectedCategory, showAllInCat, limit]);

  const totalInCategory = useMemo(() => {
    if (selectedCategory === "Favorit") {
      return menuItems.filter((i) => i.is_best_seller).length;
    }
    return menuItems.filter((i) => i.category === selectedCategory).length;
  }, [menuItems, selectedCategory]);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#FDFCF6] text-[#1F3A2B]">
      {/* 1. Dynamic Top Promo Bar */}
      {landing.promo_bar_enabled && landing.promo_bar_text.trim() && (
        <div className="bg-[#5D9668] px-3 py-2 text-center text-[11px] font-semibold leading-snug text-white sm:px-4 sm:text-xs">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-1.5">
            <Zap className="h-3.5 w-3.5 shrink-0 fill-[#FEF5D4] text-[#FEF5D4]" />
            <span className="line-clamp-2 sm:line-clamp-1">{landing.promo_bar_text}</span>
          </div>
        </div>
      )}

      {/* 2. Single-Line Desktop Header + Clean Mobile Header & Drawer */}
      <header className="sticky top-0 z-30 border-b border-[#DCE7DD] bg-[#FDFCF6]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 lg:h-[72px] lg:gap-6">
          {/* Left: Brand */}
          <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2.5">
            {landing.logo_url ? (
              <img
                src={landing.logo_url}
                alt={landing.brand_name}
                className="h-9 w-9 shrink-0 rounded-full border-2 border-[#B8DABF] object-cover lg:h-10 lg:w-10"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#B8DABF] bg-[#E5F3E7] text-[#477A52] lg:h-10 lg:w-10">
                <Coffee className="h-4 w-4 lg:h-5 lg:w-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="font-display truncate whitespace-nowrap text-base font-extrabold leading-tight tracking-tight text-[#1F3A2B] lg:text-lg">
                {landing.brand_name}
              </p>
              <p className="hidden truncate whitespace-nowrap text-[11px] font-semibold text-[#5D9668] sm:block">
                {landing.brand_subtitle}
              </p>
            </div>
          </Link>

          {/* Center: Desktop Single-Line Navigation */}
          <nav className="hidden items-center gap-5 text-sm font-semibold text-[#5C7265] lg:flex xl:gap-7">
            <a
              href="#menu-favorit"
              className="whitespace-nowrap transition hover:text-[#1F3A2B]"
            >
              Menu{" "}
              <span className="rounded-full bg-[#E5F3E7] px-1.5 py-0.5 text-[11px] font-bold text-[#477A52]">
                {menuItems.length || 109}
              </span>
            </a>
            {landing.gallery_enabled && (
              <a
                href="#suasana"
                className="whitespace-nowrap transition hover:text-[#1F3A2B]"
              >
                Galeri
              </a>
            )}
            <Link
              href="/booking"
              className="whitespace-nowrap transition hover:text-[#1F3A2B]"
            >
              Booking
            </Link>
            {(landing.story_enabled || landing.branches_section_enabled) && (
              <a
                href="#cabang"
                className="whitespace-nowrap transition hover:text-[#1F3A2B]"
              >
                Cabang &amp; Cerita
              </a>
            )}
          </nav>

          {/* Right: Desktop Branch Picker (Compact) + Single-Line Coral CTA */}
          <div className="hidden shrink-0 items-center gap-2.5 lg:flex">
            <div className="relative flex items-center">
              <MapPin className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#5D9668]" />
              <select
                aria-label="Pilih Cabang"
                value={selectedSlug}
                onChange={(e) => setSelectedSlug(e.target.value)}
                className="max-w-[175px] appearance-none truncate rounded-full border border-[#B8DABF] bg-white py-2 pl-8 pr-8 text-xs font-bold text-[#1F3A2B] shadow-2xs transition hover:border-[#5D9668] focus:border-[#5D9668] focus:outline-none"
              >
                {branches.length > 0 ? (
                  branches.map((b) => (
                    <option key={b.id} value={b.slug}>
                      {shortBranchLabel(b.name, landing.brand_name)}
                    </option>
                  ))
                ) : (
                  <option value="purwakarta">Purwakarta (Sadang)</option>
                )}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[#5C7265]" />
            </div>

            <Link
              href={`/booking?branch=${selectedSlug}`}
              className="inline-flex shrink-0 items-center whitespace-nowrap rounded-xl bg-[#EE6C4D] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#DC5A3B] xl:px-5 xl:text-sm"
            >
              {landing.navbar_cta_label}
            </Link>
          </div>

          {/* Right: Mobile Compact Actions (Booking Pill + Hamburger Menu) */}
          <div className="flex shrink-0 items-center gap-2 lg:hidden">
            <Link
              href={`/booking?branch=${selectedSlug}`}
              className="whitespace-nowrap rounded-xl bg-[#EE6C4D] px-3.5 py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-[#DC5A3B]"
            >
              Booking
            </Link>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle Menu Navigasi"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B] transition hover:bg-[#D5ECDA]"
            >
              {mobileNavOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Slide-Down Drawer */}
        {mobileNavOpen && (
          <div className="border-t border-[#DCE7DD] bg-[#FDFCF6] px-4 pb-5 pt-4 shadow-lg lg:hidden">
            {/* Branch Selector Full Width */}
            <div className="mb-4">
              <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider text-[#5D9668]">
                Pilih Lokasi Cabang
              </label>
              <div className="relative flex items-center">
                <MapPin className="pointer-events-none absolute left-3 h-4 w-4 text-[#5D9668]" />
                <select
                  aria-label="Pilih Cabang Mobile"
                  value={selectedSlug}
                  onChange={(e) => setSelectedSlug(e.target.value)}
                  className="w-full appearance-none rounded-xl border border-[#B8DABF] bg-white py-2.5 pl-9 pr-9 text-xs font-bold text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                >
                  {branches.length > 0 ? (
                    branches.map((b) => (
                      <option key={b.id} value={b.slug}>
                        {b.name}
                      </option>
                    ))
                  ) : (
                    <option value="purwakarta">Pendopo Coffee Purwakarta (Sadang)</option>
                  )}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-[#5C7265]" />
              </div>
            </div>

            {/* Mobile Nav Links */}
            <nav className="grid grid-cols-2 gap-2 text-xs font-bold">
              <a
                href="#menu-favorit"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-3.5 py-2.5 text-[#1F3A2B] hover:bg-[#E5F3E7]"
              >
                Buku Menu ({menuItems.length || 109})
              </a>
              {landing.gallery_enabled && (
                <a
                  href="#suasana"
                  onClick={() => setMobileNavOpen(false)}
                  className="rounded-xl border border-[#DCE7DD] bg-white px-3.5 py-2.5 text-[#1F3A2B] hover:bg-[#E5F3E7]"
                >
                  Galeri Suasana
                </a>
              )}
              <Link
                href={`/booking?branch=${selectedSlug}`}
                onClick={() => setMobileNavOpen(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-3.5 py-2.5 text-[#1F3A2B] hover:bg-[#E5F3E7]"
              >
                Reservasi Meja
              </Link>
              <a
                href="#cabang"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-3.5 py-2.5 text-[#1F3A2B] hover:bg-[#E5F3E7]"
              >
                Lokasi &amp; Cerita
              </a>
            </nav>

            {/* Mobile Drawer CTAs */}
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Link
                href={`/booking?branch=${selectedSlug}`}
                onClick={() => setMobileNavOpen(false)}
                className="rounded-xl bg-[#EE6C4D] py-3 text-center text-xs font-extrabold text-white shadow-xs"
              >
                {landing.navbar_cta_label}
              </Link>
              <Link
                href={`/m/${selectedSlug}/M12`}
                onClick={() => setMobileNavOpen(false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#5D9668] bg-white py-2.5 text-xs font-extrabold text-[#1F3A2B]"
              >
                <QrCode className="h-4 w-4 text-[#5D9668]" />
                {landing.hero_secondary_cta_label}
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* 3. Dynamic Hero Section (Mobile-First Polish) */}
      <section className="mx-auto max-w-7xl px-4 py-7 sm:py-12 lg:py-16">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Text Column */}
          <div className="lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2">
              {landing.hero_badge_text && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#5D9668] bg-white px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#477A52] shadow-2xs sm:px-4 sm:py-1.5 sm:text-xs">
                  <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                  {landing.hero_badge_text}
                </span>
              )}
              {landing.hero_rating_text && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF5D4] px-3 py-1 text-[11px] font-extrabold text-[#92400E] sm:py-1.5 sm:text-xs">
                  <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                  {landing.hero_rating_text}
                </span>
              )}
            </div>

            <h1 className="font-display mt-4 text-[30px] font-extrabold leading-[1.14] tracking-tight text-[#1F3A2B] sm:mt-5 sm:text-5xl lg:text-[52px]">
              {landing.hero_title_line1}{" "}
              <span className="text-[#477A52]">{landing.hero_title_highlight}</span>
            </h1>

            <p className="mt-3.5 max-w-xl text-sm leading-relaxed text-[#5C7265] sm:mt-5 sm:text-base">
              {landing.hero_description}
            </p>

            <div className="mt-6 grid grid-cols-1 gap-2.5 sm:mt-8 sm:flex sm:flex-wrap sm:items-center sm:gap-3.5">
              <Link
                href={`/booking?branch=${selectedSlug}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#EE6C4D] px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#DC5A3B]"
              >
                {landing.hero_primary_cta_label}
              </Link>
              <Link
                href={`/m/${selectedSlug}/M12`}
                className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#5D9668] bg-white px-6 py-3.5 text-sm font-bold text-[#1F3A2B] transition hover:bg-[#E5F3E7]"
              >
                <QrCode className="h-4 w-4 text-[#5D9668]" />
                {landing.hero_secondary_cta_label}
              </Link>
            </div>
          </div>

          {/* Right: Clean Unobstructed Hero Photo */}
          <div className="relative lg:col-span-6">
            <div className="relative overflow-hidden rounded-2xl border-4 border-white bg-[#E5F3E7] shadow-lg sm:rounded-3xl sm:shadow-xl">
              <img
                src={landing.hero_image_url || "/images/pendopo/hero-pendopo.jpg"}
                alt={landing.brand_name}
                className="h-60 w-full object-cover sm:h-[380px] lg:h-[440px]"
              />
              <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-[#1F3A2B]/80 px-3.5 py-1.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                <MapPin className="h-3.5 w-3.5 text-[#FEF5D4]" />
                <span>
                  {activeBranch
                    ? shortBranchLabel(activeBranch.name, landing.brand_name)
                    : "Purwakarta (Sadang)"}{" "}
                  • {landing.booking_widget_favorite_note}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Dynamic Ambience Gallery (Swipeable Carousel on Mobile, 4-Col Grid on Desktop) */}
      {landing.gallery_enabled && landing.gallery_items.length > 0 && (
        <section id="suasana" className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              {landing.gallery_badge && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5F3E7] px-3 py-1 text-[11px] font-extrabold text-[#477A52] sm:px-3.5 sm:text-xs">
                  <Camera className="h-3.5 w-3.5" />
                  {landing.gallery_badge}
                </span>
              )}
              <h2 className="font-display mt-2 text-xl font-extrabold sm:text-3xl">
                {landing.gallery_title}
              </h2>
            </div>

            {landing.instagram_handle && (
              <a
                href={landing.instagram_url || "https://instagram.com"}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#F3BFC2] bg-[#FCE4E4] px-3.5 py-1.5 text-xs font-bold text-[#1F3A2B] hover:brightness-95 sm:px-4 sm:py-2"
              >
                <Instagram className="h-3.5 w-3.5 text-[#EE6C4D]" />
                {landing.instagram_handle}
              </a>
            )}
          </div>

          <div className="mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 sm:mt-6 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 lg:grid-cols-4">
            {landing.gallery_items.map((photo) => {
              const tint =
                GALLERY_THEME_MAP[photo.color_theme] || GALLERY_THEME_MAP.mint;
              return (
                <article
                  key={photo.id}
                  className={`w-[80vw] max-w-[300px] shrink-0 snap-center overflow-hidden rounded-2xl border-2 p-3 transition hover:-translate-y-0.5 hover:shadow-md sm:w-auto sm:max-w-none ${tint}`}
                >
                  <div className="overflow-hidden rounded-xl border-2 border-white bg-white">
                    <img
                      src={photo.src}
                      alt={photo.title}
                      className="h-44 w-full object-cover"
                    />
                  </div>
                  <div className="mt-3 px-1">
                    {photo.tag && (
                      <span className="inline-block rounded-full bg-white px-2.5 py-0.5 text-[10px] font-extrabold text-[#477A52]">
                        {photo.tag}
                      </span>
                    )}
                    <h3 className="font-display mt-1.5 text-base font-extrabold text-[#1F3A2B]">
                      {photo.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#5C7265]">
                      {photo.desc}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 6. Dynamic Menu Showcase (Mobile-Friendly Horizontal Cards + Desktop 4-Col Grid) */}
      <section id="menu-favorit" className="mx-auto max-w-7xl px-4 py-8 sm:py-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#1F3A2B] sm:text-3xl">
              {landing.menu_section_title}{" "}
              <span className="text-[#5D9668]">({menuItems.length})</span>
            </h2>
            <p className="mt-1 text-xs text-[#5C7265] sm:text-sm">
              {landing.menu_section_subtitle}
            </p>
          </div>
          <Link
            href={`/m/${selectedSlug}/M12`}
            className="rounded-full border border-[#B8DABF] bg-[#E5F3E7] px-4 py-2 text-xs font-bold text-[#1F3A2B] transition hover:bg-[#5D9668] hover:text-white"
          >
            Mode Pesan QR →
          </Link>
        </div>

        {/* Horizontal Scrollable Category Pills */}
        <div className="mt-4 flex gap-2 overflow-x-auto pb-2 sm:mt-5">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => {
                setSelectedCategory(cat);
                setShowAllInCat(false);
              }}
              className={`shrink-0 rounded-full border-2 px-3.5 py-1.5 text-xs font-bold transition sm:px-4 ${
                selectedCategory === cat
                  ? "border-[#5D9668] bg-[#5D9668] text-white"
                  : "border-[#B8DABF] bg-white text-[#1F3A2B] hover:bg-[#E5F3E7]"
              }`}
            >
              {cat === "Favorit" ? "⭐ Favorit & Signature" : cat}
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-3.5 sm:mt-6 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
          {loading
            ? Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded-2xl border border-[#DCE7DD] bg-[#E5F3E7]/50 sm:h-72"
                />
              ))
            : displayedMenu.map((item, idx) => {
                const pastelCls = PASTEL_CARD_THEMES[idx % PASTEL_CARD_THEMES.length];
                return (
                  <div
                    key={item.id}
                    className={`group flex flex-row gap-3.5 overflow-hidden rounded-2xl border-2 p-3 transition hover:-translate-y-0.5 hover:shadow-md sm:flex-col sm:gap-0 sm:p-4 ${pastelCls}`}
                  >
                    {/* Mobile thumbnail on left; Desktop image in middle */}
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border-2 border-white bg-white shadow-2xs sm:order-2 sm:mt-3.5 sm:h-36 sm:w-full">
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      {!item.is_available && (
                        <span className="absolute inset-0 flex items-center justify-center bg-[#1F3A2B]/70 text-[10px] font-extrabold text-white sm:text-xs">
                          HABIS
                        </span>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col sm:order-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display line-clamp-2 text-sm font-extrabold leading-snug text-[#1F3A2B] sm:text-base">
                          {item.name}
                        </h3>
                        <span className="tabular-nums shrink-0 rounded-full bg-[#EE6C4D] px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-2xs sm:py-1 sm:text-xs">
                          {formatRp(item.price)}
                        </span>
                      </div>

                      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#5C7265] sm:mt-1.5 sm:text-xs">
                        {item.description}
                      </p>

                      {/* Mobile bottom row inside text column */}
                      <div className="mt-auto flex items-center justify-between pt-2 text-[11px] sm:hidden">
                        <span className="truncate font-semibold text-[#477A52]">
                          {item.category}
                        </span>
                        <Link
                          href={`/m/${selectedSlug}/M12`}
                          className="shrink-0 rounded-lg bg-white px-2.5 py-1 font-bold text-[#1F3A2B] shadow-2xs"
                        >
                          Pesan QR
                        </Link>
                      </div>
                    </div>

                    {/* Desktop bottom row */}
                    <div className="hidden items-center justify-between pt-3 text-xs sm:order-3 sm:flex">
                      <span className="truncate pr-2 font-semibold text-[#477A52]">
                        {item.category}
                      </span>
                      <Link
                        href={`/m/${selectedSlug}/M12`}
                        className="shrink-0 rounded-lg bg-white px-3 py-1.5 font-bold text-[#1F3A2B] shadow-2xs transition hover:bg-[#5D9668] hover:text-white"
                      >
                        Pesan QR
                      </Link>
                    </div>
                  </div>
                );
              })}
        </div>

        {totalInCategory > limit && !showAllInCat && (
          <div className="mt-6 text-center">
            <button
              onClick={() => setShowAllInCat(true)}
              className="w-full rounded-xl border-2 border-[#5D9668] bg-white px-6 py-3 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#E5F3E7] sm:w-auto sm:py-2.5"
            >
              Tampilkan Semua {totalInCategory} Menu di Kategori {selectedCategory}
            </button>
          </div>
        )}
      </section>

      {/* 7. Dynamic Story Section & 8. Branches Section */}
      {(landing.story_enabled || landing.branches_section_enabled) && (
        <section
          id="cabang"
          className="mt-6 border-t-2 border-[#B8DABF] bg-[#E5F3E7] px-4 py-10 sm:mt-8 sm:py-14"
        >
          <div className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
            {landing.story_enabled && (
              <div className="grid items-center gap-5 rounded-2xl border-2 border-white bg-white p-4 shadow-sm sm:rounded-3xl sm:p-6 lg:grid-cols-12 lg:gap-8 lg:p-8">
                <div className="lg:col-span-5">
                  <div className="overflow-hidden rounded-xl border-2 border-[#B8DABF] sm:rounded-2xl">
                    <img
                      src={landing.story_image_url || "/images/pendopo/joglo-ceiling-real.jpg"}
                      alt={landing.story_title}
                      className="h-44 w-full object-cover sm:h-52"
                    />
                  </div>
                  {landing.story_image_caption && (
                    <p className="mt-2 text-center text-[11px] font-semibold text-[#5C7265]">
                      {landing.story_image_caption}
                    </p>
                  )}
                </div>
                <div className="lg:col-span-7">
                  {landing.story_badge && (
                    <span className="inline-block rounded-full bg-[#FEF5D4] px-3 py-1 text-[11px] font-extrabold text-[#92400E] sm:px-3.5 sm:text-xs">
                      {landing.story_badge}
                    </span>
                  )}
                  <h2 className="font-display mt-2 text-xl font-extrabold text-[#1F3A2B] sm:text-3xl">
                    {landing.story_title}
                  </h2>
                  <p className="mt-2.5 whitespace-pre-line text-xs leading-relaxed text-[#5C7265] sm:mt-3 sm:text-sm">
                    {landing.story_body}
                  </p>
                </div>
              </div>
            )}

            {landing.branches_section_enabled && (
              <div className="grid gap-4 md:grid-cols-3 sm:gap-5">
                {branches.map((b, i) => (
                  <div
                    key={b.id}
                    className="rounded-2xl border-2 border-white bg-white p-4 shadow-xs sm:p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-extrabold text-[#1F3A2B] sm:text-lg">
                        {b.name}
                      </h3>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold sm:text-[11px] ${
                          b.is_open
                            ? "bg-[#E5F3E7] text-[#2F855A]"
                            : "bg-[#FCE4E4] text-[#DC2626]"
                        }`}
                      >
                        {b.is_open ? "Buka" : "Tutup"}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#5C7265]">
                      {b.address}
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#DCE7DD] pt-3 text-xs">
                      <span className="inline-flex items-center gap-1 font-bold text-[#477A52]">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{b.opening_hours}</span>
                      </span>
                      <Link
                        href={`/booking?branch=${b.slug}`}
                        className={`shrink-0 rounded-full px-3.5 py-1 font-bold text-white ${
                          i % 2 === 0 ? "bg-[#EE6C4D]" : "bg-[#5D9668]"
                        }`}
                      >
                        Booking
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Dynamic Footer */}
      {landing.footer_copyright && (
        <footer className="border-t border-[#B8DABF] bg-[#5D9668] px-4 py-4 pb-20 text-center text-xs font-semibold text-white sm:pb-4">
          {landing.footer_copyright}
        </footer>
      )}

      {/* Floating Bottom-Right Booking Cepat Widget (Follows Scroll, Never Blocks Center/Hero) */}
      {landing.booking_widget_enabled && (
        <div className="fixed bottom-4 right-4 z-40 sm:bottom-6 sm:right-6">
          {quickBookOpen ? (
            <div className="w-[calc(100vw-2rem)] max-w-[320px] overflow-hidden rounded-2xl border-2 border-[#B8DABF] bg-white shadow-2xl">
              {/* Widget Header */}
              <div className="flex items-center justify-between bg-[#5D9668] px-4 py-3 text-white">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 fill-[#FEF5D4] text-[#FEF5D4]" />
                  <p className="font-display text-sm font-extrabold">
                    {landing.booking_widget_title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickBookOpen(false)}
                  aria-label="Tutup Booking Cepat"
                  className="rounded-lg bg-white/20 p-1 text-white transition hover:bg-white/30"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Widget Body — Clean & Symmetrical */}
              <div className="space-y-3 p-4 text-xs">
                <div className="flex items-center justify-between rounded-xl bg-[#E5F3E7]/70 px-3 py-2">
                  <div className="min-w-0 pr-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#5C7265]">
                      Cabang Aktif
                    </p>
                    <p className="truncate font-extrabold text-[#1F3A2B]">
                      {activeBranch
                        ? shortBranchLabel(activeBranch.name, landing.brand_name)
                        : "Purwakarta (Sadang)"}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-extrabold text-[#477A52] shadow-2xs">
                    {landing.booking_widget_favorite_note}
                  </span>
                </div>

                {/* Symmetrical 2-column inputs (equal width & aligned chevrons) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-bold text-[#5C7265]">
                      Jam Datang
                    </span>
                    <div className="relative">
                      <select
                        value={bookingTime}
                        onChange={(e) => setBookingTime(e.target.value)}
                        className="w-full appearance-none truncate rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] py-2.5 pl-3 pr-7 text-xs font-bold text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                      >
                        {landing.booking_widget_time_slots.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C7265]" />
                    </div>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] font-bold text-[#5C7265]">
                      Jumlah Tamu
                    </span>
                    <div className="relative">
                      <select
                        value={guestCount}
                        onChange={(e) => setGuestCount(Number(e.target.value))}
                        className="w-full appearance-none rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] py-2.5 pl-3 pr-7 text-xs font-bold text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
                      >
                        {[2, 4, 6, 8, 10].map((n) => (
                          <option key={n} value={n}>
                            {n} Orang
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C7265]" />
                    </div>
                  </label>
                </div>

                <Link
                  href={`/booking?branch=${selectedSlug}&guests=${guestCount}`}
                  className="block w-full rounded-xl bg-[#EE6C4D] py-3 text-center text-xs font-extrabold text-white shadow-xs transition hover:bg-[#DC5A3B]"
                >
                  {landing.booking_widget_cta_label}
                </Link>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setQuickBookOpen(true)}
              className="group inline-flex items-center gap-2 rounded-full border-2 border-white bg-[#EE6C4D] px-4 py-3 text-xs font-extrabold text-white shadow-xl transition hover:-translate-y-0.5 hover:bg-[#DC5A3B] sm:px-5 sm:py-3.5 sm:text-sm"
            >
              <Zap className="h-4 w-4 fill-[#FEF5D4] text-[#FEF5D4]" />
              <span>{landing.booking_widget_title}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
