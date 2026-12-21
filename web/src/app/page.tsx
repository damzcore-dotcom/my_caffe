"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CalendarCheck,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coffee,
  Instagram,
  Leaf,
  MapPin,
  Menu,
  Mic2,
  Music,
  QrCode,
  Search,
  Sparkles,
  Star,
  Ticket,
  Trees,
  Tv,
  Users,
  UtensilsCrossed,
  X,
  Zap,
} from "lucide-react";
import {
  apiFetch,
  DEFAULT_BRANCH_SLUG,
  DEFAULT_CAFE_SLUG,
  formatRp,
} from "@/lib/api";
import { useCafeBrand } from "@/lib/brand";
import { CafeBrandLogo } from "@/components/CafeBrandLogo";
import type {
  Branch,
  CafeEvent,
  CafeFacility,
  GalleryPhotoItem,
  LandingPageConfig,
  PublicMenuItem,
} from "@/lib/types";

const PASTEL_CARD_THEMES = [
  "bg-[#E5F3E7]/85 border-[#B8DABF] hover:border-[#5D9668]",
  "bg-[#FEF5D4]/85 border-[#F5DF98] hover:border-[#D97706]",
  "bg-[#E3F0FB]/85 border-[#B7D5F0] hover:border-[#3B82F6]",
  "bg-[#FCE4E4]/85 border-[#F3BFC2] hover:border-[#EE6C4D]",
];

const GALLERY_THEME_MAP: Record<GalleryPhotoItem["color_theme"], string> = {
  mint: "border-[#B8DABF] bg-[#E5F3E7]/90",
  butter: "border-[#F5DF98] bg-[#FEF5D4]/90",
  sky: "border-[#B7D5F0] bg-[#E3F0FB]/90",
  pink: "border-[#F3BFC2] bg-[#FCE4E4]/90",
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
  const brand = useCafeBrand();
  const [landing, setLanding] = useState<LandingPageConfig>(FALLBACK_LANDING);
  const [events, setEvents] = useState<CafeEvent[]>([]);
  const [facilities, setFacilities] = useState<CafeFacility[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isMultiBranch, setIsMultiBranch] = useState<boolean>(true);
  const [selectedSlug, setSelectedSlug] = useState<string>(DEFAULT_BRANCH_SLUG);
  const [categories, setCategories] = useState<string[]>([]);
  const [menuItems, setMenuItems] = useState<PublicMenuItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("Favorit");
  const [menuSearch, setMenuSearch] = useState<string>("");
  const [showAllInCat, setShowAllInCat] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [quickBookOpen, setQuickBookOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    src: string;
    title: string;
    tag?: string;
    desc?: string;
  } | null>(null);

  const [bookingTime, setBookingTime] = useState("16:00 WIB (Golden Hour)");
  const [guestCount, setGuestCount] = useState(4);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    Promise.all([
      apiFetch<LandingPageConfig>(`/public/${DEFAULT_CAFE_SLUG}/landing`),
      apiFetch<{ tenant?: { multi_branch_enabled?: boolean }; branches: Branch[] }>(
        `/public/${DEFAULT_CAFE_SLUG}/branches`
      ),
      apiFetch<CafeEvent[]>(`/public/${DEFAULT_CAFE_SLUG}/events`).catch(() => []),
      apiFetch<CafeFacility[]>(`/public/${DEFAULT_CAFE_SLUG}/facilities`).catch(() => []),
    ])
      .then(([landingRes, branchRes, eventsRes, facilitiesRes]) => {
        setLanding(landingRes);
        setEvents(eventsRes);
        setFacilities(facilitiesRes);
        if (landingRes.booking_widget_time_slots.length > 0) {
          setBookingTime(landingRes.booking_widget_time_slots[0]);
        }
        setBranches(branchRes.branches);
        const multi =
          (branchRes.tenant?.multi_branch_enabled ?? true) &&
          branchRes.branches.length > 1;
        setIsMultiBranch(multi);
        if (branchRes.branches.length > 0) {
          setSelectedSlug((prev) =>
            branchRes.branches.some((b) => b.slug === prev)
              ? prev
              : branchRes.branches[0].slug
          );
        }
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

  const filteredMenuPool = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (q) {
      return menuItems.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q)
      );
    }
    return selectedCategory === "Favorit"
      ? menuItems.filter((i) => i.is_best_seller)
      : menuItems.filter((i) => i.category === selectedCategory);
  }, [menuItems, selectedCategory, menuSearch]);

  const displayedMenu = useMemo(() => {
    if (menuSearch.trim() || showAllInCat) return filteredMenuPool;
    return filteredMenuPool.slice(0, limit);
  }, [filteredMenuPool, menuSearch, showAllInCat, limit]);

  const totalInCategory = filteredMenuPool.length;

  return (
    /* NOTE: overflow-x-clip (NOT overflow-x-hidden) preserves native position:sticky on <header>! */
    <div className="min-h-screen overflow-x-clip bg-[#FDFCF6] text-[#1F3A2B]">
      {/* 1. Dynamic Top Promo Bar */}
      {landing.promo_bar_enabled && landing.promo_bar_text.trim() && (
        <div className="bg-gradient-to-r from-[#477A52] via-[#5D9668] to-[#477A52] px-3 py-2 text-center text-[11px] font-semibold leading-snug text-white sm:px-4 sm:text-xs">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-2">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15">
              <Zap className="h-3 w-3 fill-[#FEF5D4] text-[#FEF5D4]" />
            </span>
            <span className="line-clamp-2 sm:line-clamp-1">{landing.promo_bar_text}</span>
          </div>
        </div>
      )}

      {/* 2. True Sticky Frosted-Glass Header (Smoothly Follows Scroll Down on Desktop & Mobile) */}
      <header
        className={`sticky top-0 z-40 transition-all duration-300 ${
          isScrolled
            ? "border-b border-[#B8DABF]/90 bg-[#FDFCF6]/90 shadow-[0_10px_30px_-10px_rgba(31,58,43,0.14)] backdrop-blur-xl"
            : "border-b border-[#DCE7DD]/80 bg-[#FDFCF6]/95 backdrop-blur-md"
        }`}
      >
        <div
          className={`mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 transition-all duration-300 lg:gap-6 ${
            isScrolled ? "h-14 lg:h-16" : "h-16 lg:h-[76px]"
          }`}
        >
          {/* Left: Brand */}
          <Link href="/" className="group flex min-w-0 shrink-0 items-center gap-2.5">
            <CafeBrandLogo
              logoUrl={landing.logo_url || brand.logo_url}
              cafeName={landing.brand_name || brand.name}
              size="md"
              shape="circle"
              className="border-2 border-[#B8DABF] transition group-hover:scale-105"
            />
            <div className="min-w-0">
              <p className="font-display truncate whitespace-nowrap text-base font-extrabold leading-tight tracking-tight text-[#1F3A2B] lg:text-lg">
                {landing.brand_name || brand.name}
              </p>
              <p className="hidden truncate whitespace-nowrap text-[11px] font-semibold text-[#5D9668] sm:block">
                {landing.brand_subtitle}
              </p>
            </div>
          </Link>

          {/* Center: Desktop Single-Line Navigation */}
          <nav className="hidden items-center gap-1 rounded-full border border-[#DCE7DD]/80 bg-white/75 p-1 text-sm font-semibold text-[#5C7265] shadow-2xs lg:flex">
            <a
              href="#menu-favorit"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 transition hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
            >
              Menu
              <span className="rounded-full bg-[#E5F3E7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#477A52]">
                {menuItems.length || 109}
              </span>
            </a>
            {landing.gallery_enabled && (
              <a
                href="#suasana"
                className="whitespace-nowrap rounded-full px-3.5 py-1.5 transition hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
              >
                Galeri
              </a>
            )}
            {brand.modules.facilities && facilities.length > 0 && (
              <a
                href="#fasilitas"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 transition hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
              >
                Fasilitas
                <span className="rounded-full bg-[#E5F3E7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#477A52]">
                  {facilities.length}
                </span>
              </a>
            )}
            {brand.modules.events && events.length > 0 && (
              <a
                href="#event"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 transition hover:bg-[#FEF5D4] hover:text-[#1F3A2B]"
              >
                Event
                <span className="rounded-full bg-[#FEF5D4] px-1.5 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                  {events.length}
                </span>
              </a>
            )}
            <Link
              href={`/booking?branch=${selectedSlug}`}
              className="whitespace-nowrap rounded-full px-3.5 py-1.5 transition hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
            >
              Booking
            </Link>
            {(landing.story_enabled || landing.branches_section_enabled) && (
              <a
                href="#cabang"
                className="whitespace-nowrap rounded-full px-3.5 py-1.5 transition hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
              >
                {isMultiBranch ? "Cabang & Cerita" : "Lokasi & Cerita"}
              </a>
            )}
          </nav>

          {/* Right: Desktop Branch Picker (only when Multi-Branch enabled) + Coral CTA */}
          <div className="hidden shrink-0 items-center gap-2.5 lg:flex">
            {isMultiBranch && (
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
            )}

            <Link
              href={`/booking?branch=${selectedSlug}`}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#EE6C4D] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm shadow-[#EE6C4D]/25 transition hover:-translate-y-0.5 hover:bg-[#DC5A3B] xl:text-sm"
            >
              <span>{landing.navbar_cta_label}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Right: Mobile Compact Actions */}
          <div className="flex shrink-0 items-center gap-2 lg:hidden">
            <Link
              href={`/booking?branch=${selectedSlug}`}
              className="whitespace-nowrap rounded-full bg-[#EE6C4D] px-3.5 py-2 text-xs font-extrabold text-white shadow-2xs transition hover:bg-[#DC5A3B]"
            >
              Booking
            </Link>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle Menu Navigasi"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B] transition hover:bg-[#D5ECDA]"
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
          <div className="border-t border-[#DCE7DD] bg-[#FDFCF6] px-4 pb-5 pt-4 shadow-xl lg:hidden">
            {isMultiBranch && (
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
            )}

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
              {brand.modules.facilities && facilities.length > 0 && (
                <a
                  href="#fasilitas"
                  onClick={() => setMobileNavOpen(false)}
                  className="rounded-xl border border-[#B8DABF] bg-[#E5F3E7]/70 px-3.5 py-2.5 text-[#1F3A2B] hover:bg-[#E5F3E7]"
                >
                  Fasilitas &amp; Karaoke ({facilities.length})
                </a>
              )}
              {brand.modules.events && events.length > 0 && (
                <a
                  href="#event"
                  onClick={() => setMobileNavOpen(false)}
                  className="rounded-xl border border-[#F5DF98] bg-[#FEF5D4]/60 px-3.5 py-2.5 text-[#92400E] hover:bg-[#FEF5D4]"
                >
                  Event &amp; Live Music ({events.length})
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

      {/* 2B. Mobile Visual Cafe Tour Strip (Direct Visual Preview for Phone Visitors) */}
      <section
        aria-label="Jelajahi Visual Kafe di Ponsel"
        className="border-b border-[#DCE7DD]/80 bg-white/90 px-4 py-3 md:hidden"
      >
        <div className="mb-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#1F3A2B]">
            <Camera className="h-3.5 w-3.5 text-[#5D9668]" />
            Lihat Suasana &amp; Area Kafe
          </span>
          <a
            href="#galeri"
            className="text-[11px] font-bold text-[#477A52] hover:underline"
          >
            Semua Foto →
          </a>
        </div>
        <div className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1">
          {[
            {
              id: "hero-spot",
              src: landing.hero_image_url || "/images/pendopo/hero-pendopo.jpg",
              title: landing.brand_name || "Area Utama",
              tag: "Suasana Utama",
              desc: landing.hero_description,
            },
            ...landing.gallery_items.map((g) => ({
              id: g.id,
              src: g.src,
              title: g.title,
              tag: g.tag,
              desc: g.desc,
            })),
            ...(brand.modules.facilities
              ? facilities.slice(0, 3).map((f) => ({
                  id: `fac-${f.id}`,
                  src: f.image_url,
                  title: f.name,
                  tag: f.category,
                  desc: f.tagline || f.description,
                }))
              : []),
          ].map((spot) => (
            <button
              key={spot.id}
              type="button"
              onClick={() =>
                setLightboxPhoto({
                  src: spot.src,
                  title: spot.title,
                  tag: spot.tag,
                  desc: spot.desc,
                })
              }
              className="group relative h-24 w-32 shrink-0 snap-start overflow-hidden rounded-2xl border border-[#DCE7DD] bg-[#E5F3E7] text-left shadow-2xs"
            >
              <img
                src={spot.src}
                alt={spot.title}
                className="h-full w-full object-cover transition duration-300 group-active:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
              {spot.tag && (
                <span className="absolute left-1.5 top-1.5 max-w-[90%] truncate rounded-full bg-white/90 px-1.5 py-0.5 text-[9px] font-extrabold text-[#1F3A2B]">
                  {spot.tag}
                </span>
              )}
              <p className="absolute bottom-1.5 left-2 right-2 line-clamp-1 text-[10px] font-extrabold text-white">
                {spot.title}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Elevated Botanical Hero Section */}
      <section className="relative overflow-hidden">
        {/* Soft Ambient Pastel Matcha & Butter Glow */}
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#E5F3E7] opacity-80 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 top-12 h-96 w-96 rounded-full bg-[#FEF5D4] opacity-75 blur-3xl" />

        <div className="relative mx-auto max-w-7xl px-4 pb-10 pt-8 sm:pb-14 sm:pt-12 lg:pb-16 lg:pt-14">
          <div className="grid items-center gap-9 lg:grid-cols-12 lg:gap-12">
            {/* Left: Editorial Copy + CTAs + Trust Metrics */}
            <div className="lg:col-span-6">
              <div className="flex flex-wrap items-center gap-2">
                {landing.hero_badge_text && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B8DABF] bg-white px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#477A52] shadow-2xs sm:text-xs">
                    <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                    {landing.hero_badge_text}
                  </span>
                )}
                {landing.hero_rating_text && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5DF98] bg-[#FEF5D4] px-3.5 py-1.5 text-[11px] font-extrabold text-[#92400E] shadow-2xs sm:text-xs">
                    <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                    {landing.hero_rating_text}
                  </span>
                )}
              </div>

              <h1 className="font-display mt-5 text-[32px] font-extrabold leading-[1.12] tracking-tight text-[#1F3A2B] sm:text-5xl lg:text-[54px]">
                {landing.hero_title_line1}{" "}
                <span className="relative inline-block text-[#477A52]">
                  <span className="relative z-10">{landing.hero_title_highlight}</span>
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1 left-0 -z-0 h-3.5 w-full rounded-full bg-[#FEF5D4] sm:bottom-1.5 sm:h-4"
                  />
                </span>
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#5C7265] sm:mt-5 sm:text-base">
                {landing.hero_description}
              </p>

              {/* Primary & Secondary CTAs */}
              <div className="mt-6 grid grid-cols-1 gap-3 sm:mt-8 sm:flex sm:flex-wrap sm:items-center">
                <Link
                  href={`/booking?branch=${selectedSlug}`}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#EE6C4D] px-6 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-[#EE6C4D]/25 transition hover:-translate-y-0.5 hover:bg-[#DC5A3B]"
                >
                  <CalendarCheck className="h-4 w-4" />
                  {landing.hero_primary_cta_label}
                </Link>
                <Link
                  href={`/m/${selectedSlug}/M12`}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-[#5D9668] bg-white px-6 py-3.5 text-sm font-extrabold text-[#1F3A2B] shadow-2xs transition hover:-translate-y-0.5 hover:bg-[#E5F3E7]"
                >
                  <QrCode className="h-4 w-4 text-[#5D9668]" />
                  {landing.hero_secondary_cta_label}
                </Link>
              </div>
              <div className="mt-3">
                <Link
                  href="/booking?tab=map"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#477A52] hover:underline"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#EE6C4D]" />
                  Sudah reservasi? Lihat Peta Lokasi Meja Anda →
                </Link>
              </div>

              {/* Balanced 3-Card Trust Highlights */}
              <div className="mt-7 grid grid-cols-3 gap-2 sm:mt-9 sm:gap-3.5">
                <div className="rounded-2xl border border-[#B8DABF] bg-[#E5F3E7]/75 p-2.5 shadow-2xs sm:p-3">
                  <div className="flex items-center gap-1 text-[#477A52] sm:gap-1.5">
                    <UtensilsCrossed className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                    <span className="tabular-nums font-display text-sm font-extrabold text-[#1F3A2B] sm:text-lg">
                      {menuItems.length || 109}+
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] font-bold leading-tight text-[#5C7265] sm:text-[11px]">
                    Menu Kopi &amp; Kuliner
                  </p>
                </div>

                <div className="rounded-2xl border border-[#F5DF98] bg-[#FEF5D4]/80 p-2.5 shadow-2xs sm:p-3">
                  <div className="flex items-center gap-1 text-[#B45309] sm:gap-1.5">
                    <Trees className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                    <span className="font-display text-sm font-extrabold text-[#1F3A2B] sm:text-lg">
                      Joglo
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] font-bold leading-tight text-[#5C7265] sm:text-[11px]">
                    Taman &amp; Gazebo Asri
                  </p>
                </div>

                <div className="rounded-2xl border border-[#B7D5F0] bg-[#E3F0FB]/80 p-2.5 shadow-2xs sm:p-3">
                  <div className="flex items-center gap-1 text-[#1D4ED8] sm:gap-1.5">
                    <QrCode className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                    <span className="font-display text-sm font-extrabold text-[#1F3A2B] sm:text-lg">
                      QR Fast
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] font-bold leading-tight text-[#5C7265] sm:text-[11px]">
                    Pesan Tanpa Antre
                  </p>
                </div>
              </div>
            </div>

            {/* Right: Layered Editorial Hero Photo */}
            <div className="relative lg:col-span-6">
              {/* Soft decorative pastel backplate */}
              <div
                aria-hidden="true"
                className="absolute -inset-2.5 hidden rotate-[1.8deg] rounded-[32px] border-2 border-[#B8DABF] bg-[#E5F3E7]/85 sm:block"
              />
              <div className="relative overflow-hidden rounded-3xl border-4 border-white bg-[#E5F3E7] shadow-2xl shadow-[#1F3A2B]/15">
                <img
                  src={landing.hero_image_url || "/images/pendopo/hero-pendopo.jpg"}
                  alt={landing.brand_name}
                  className="h-64 w-full object-cover transition duration-700 hover:scale-[1.03] sm:h-[400px] lg:h-[465px]"
                />
                {/* Subtle gradient scrim for clean badge contrast */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#1F3A2B]/70 via-[#1F3A2B]/25 to-transparent" />

                {/* Top-Left Live Status Pill */}
                <div className="absolute left-3.5 top-3.5 inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/90 px-3 py-1.5 text-[11px] font-extrabold text-[#1F3A2B] shadow-md backdrop-blur-md">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2F855A] opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-[#2F855A]" />
                  </span>
                  <span>
                    {activeBranch?.is_open === false
                      ? "Tutup Sementara"
                      : `Buka Hari Ini • ${activeBranch?.opening_hours || "08:00 - 22:00"}`}
                  </span>
                </div>

                {/* Bottom-Left Location Chip */}
                <div className="absolute bottom-3.5 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#1F3A2B]/80 px-3.5 py-1.5 text-[11px] font-bold text-white backdrop-blur-md">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FEF5D4]" />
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
          </div>
        </div>
      </section>

      {/* 4. Signature Experience Ribbon */}
      <section className="border-y border-[#DCE7DD] bg-white/80">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-3 px-4 py-5 lg:grid-cols-4 lg:gap-6">
          {[
            {
              icon: Leaf,
              title: "Arsitektur Joglo Asli",
              sub: "Ruang terbuka sejuk dikelilingi taman hijau",
              tint: "bg-[#E5F3E7] text-[#477A52]",
            },
            {
              icon: Coffee,
              title: "Specialty & Matcha",
              sub: "House blend pilihan & Uji Matcha premium",
              tint: "bg-[#FEF5D4] text-[#B45309]",
            },
            {
              icon: QrCode,
              title: "QR Order & QRIS",
              sub: "Pesan & bayar langsung dari meja Anda",
              tint: "bg-[#E3F0FB] text-[#1D4ED8]",
            },
            {
              icon: CalendarCheck,
              title: "Booking & Pre-Order",
              sub: "Amankan meja Joglo/Gazebo sebelum tiba",
              tint: "bg-[#FCE4E4] text-[#DC2626]",
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div key={feat.title} className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${feat.tint}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-[#1F3A2B] sm:text-sm">
                    {feat.title}
                  </p>
                  <p className="line-clamp-1 text-[11px] text-[#5C7265]">{feat.sub}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Dynamic Ambience Gallery */}
      {landing.gallery_enabled && landing.gallery_items.length > 0 && (
        <section id="suasana" className="scroll-mt-24 mx-auto max-w-7xl px-4 py-10 sm:py-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              {landing.gallery_badge && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-1 text-[11px] font-extrabold text-[#477A52] sm:text-xs">
                  <Camera className="h-3.5 w-3.5" />
                  {landing.gallery_badge}
                </span>
              )}
              <h2 className="font-display mt-2.5 text-2xl font-extrabold tracking-tight text-[#1F3A2B] sm:text-3xl lg:text-4xl">
                {landing.gallery_title}
              </h2>
            </div>

            {landing.instagram_handle && (
              <a
                href={landing.instagram_url || "https://instagram.com"}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border-2 border-[#F3BFC2] bg-[#FCE4E4] px-4 py-2 text-xs font-extrabold text-[#1F3A2B] shadow-2xs transition hover:-translate-y-0.5 hover:bg-[#F9D2D2]"
              >
                <Instagram className="h-4 w-4 text-[#EE6C4D]" />
                <span>Ikuti {landing.instagram_handle}</span>
              </a>
            )}
          </div>

          <div className="mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 sm:mt-8 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 lg:grid-cols-4">
            {landing.gallery_items.map((photo) => {
              const tint =
                GALLERY_THEME_MAP[photo.color_theme] || GALLERY_THEME_MAP.mint;
              return (
                <article
                  key={photo.id}
                  onClick={() =>
                    setLightboxPhoto({
                      src: photo.src,
                      title: photo.title,
                      tag: photo.tag,
                      desc: photo.desc,
                    })
                  }
                  className={`group w-[82vw] max-w-[310px] shrink-0 cursor-pointer snap-center overflow-hidden rounded-3xl border-2 p-3 shadow-xs transition duration-300 hover:-translate-y-1 hover:shadow-xl sm:w-auto sm:max-w-none ${tint}`}
                >
                  <div className="relative overflow-hidden rounded-2xl border-2 border-white bg-white shadow-2xs">
                    <img
                      src={photo.src}
                      alt={photo.title}
                      className="h-48 w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    {photo.tag && (
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-extrabold text-[#1F3A2B] shadow-sm backdrop-blur-xs">
                        {photo.tag}
                      </span>
                    )}
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[9px] font-bold text-white backdrop-blur-xs">
                      <Camera className="h-2.5 w-2.5" />
                      Perbesar
                    </span>
                  </div>
                  <div className="mt-3.5 px-1 pb-1">
                    <h3 className="font-display text-base font-extrabold leading-snug text-[#1F3A2B]">
                      {photo.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#5C7265]">
                      {photo.desc}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 5B. Dynamic Event & Live Music Showcase (Managed in Admin /dashboard/events) */}
      {brand.modules.events && events.length > 0 && (
        <section
          id="event"
          className="scroll-mt-24 border-t border-[#DCE7DD]/80 bg-gradient-to-b from-[#FEF5D4]/45 via-[#FDFCF6] to-[#FDFCF6] py-10 sm:py-14"
        >
          <div className="mx-auto max-w-7xl px-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5DF98] bg-[#FEF5D4] px-3.5 py-1 text-[11px] font-extrabold text-[#92400E] sm:text-xs">
                  <Music className="h-3.5 w-3.5 text-[#EE6C4D]" />
                  Agenda Event, Live Music &amp; Nobar
                </span>
                <h2 className="font-display mt-2.5 text-2xl font-extrabold tracking-tight text-[#1F3A2B] sm:text-3xl lg:text-4xl">
                  Seru-Seruan Bareng di {landing.brand_name}
                </h2>
                <p className="mt-1 text-xs text-[#5C7265] sm:text-sm">
                  Dari Live Acoustic malam minggu, Nonton Bareng Big Match layar lebar, hingga Workshop Kopi — amankan meja terbaikmu sebelum penuh!
                </p>
              </div>
              <Link
                href={`/booking?branch=${selectedSlug}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#EE6C4D] px-5 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:-translate-y-0.5 hover:bg-[#DC5A3B]"
              >
                <CalendarCheck className="h-4 w-4" />
                <span>Booking Meja Event</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {events.map((ev, idx) => {
                const isNobar = ev.category.toLowerCase().includes("nobar");
                const cardBorder =
                  idx % 3 === 0
                    ? "border-[#F5DF98] hover:border-[#EE6C4D]"
                    : idx % 3 === 1
                    ? "border-[#B8DABF] hover:border-[#5D9668]"
                    : "border-[#B7D5F0] hover:border-[#2563EB]";
                return (
                  <article
                    key={ev.id}
                    className={`group flex flex-col overflow-hidden rounded-3xl border-2 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl ${cardBorder}`}
                  >
                    <div className="relative h-48 overflow-hidden bg-[#1F3A2B]">
                      <img
                        src={ev.poster_url}
                        alt={ev.title}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#1F3A2B]/80 to-transparent" />

                      <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#1F3A2B]/90 px-3 py-1 text-[10px] font-extrabold text-white backdrop-blur-xs">
                          {isNobar ? (
                            <Tv className="h-3 w-3 text-[#FEF5D4]" />
                          ) : (
                            <Music className="h-3 w-3 text-[#FEF5D4]" />
                          )}
                          {ev.category}
                        </span>
                        {ev.is_featured && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#EE6C4D] px-2.5 py-1 text-[10px] font-extrabold text-white shadow-xs">
                            <Star className="h-2.5 w-2.5 fill-[#FEF5D4] text-[#FEF5D4]" />
                            Utama
                          </span>
                        )}
                      </div>

                      {ev.ticket_label && (
                        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-[#FEF5D4] px-3 py-1 text-[10px] font-extrabold text-[#92400E] shadow-xs">
                          <Ticket className="h-3 w-3" />
                          {ev.ticket_label}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col p-5">
                      <h3 className="font-display text-lg font-extrabold leading-snug text-[#1F3A2B]">
                        {ev.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#5C7265]">
                        {ev.description}
                      </p>

                      <div className="mt-4 space-y-1.5 rounded-2xl bg-[#FDFCF6] p-3 text-[11px] font-bold text-[#1F3A2B] border border-[#DCE7DD]">
                        <div className="flex items-center gap-2 text-[#477A52]">
                          <Calendar className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {ev.event_date} • {ev.event_time}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[#5C7265]">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#EE6C4D]" />
                          <span className="truncate">{ev.location_area}</span>
                        </div>
                        {ev.performer_or_host && (
                          <div className="flex items-center gap-2 text-[#5C7265]">
                            <Mic2 className="h-3.5 w-3.5 shrink-0 text-[#5D9668]" />
                            <span className="truncate">{ev.performer_or_host}</span>
                          </div>
                        )}
                      </div>

                      <div className="mt-4 pt-1">
                        <Link
                          href={`/booking?branch=${selectedSlug}`}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#5D9668] py-2.5 text-xs font-extrabold text-white shadow-2xs transition hover:bg-[#477A52]"
                        >
                          <CalendarCheck className="h-3.5 w-3.5" />
                          Amankan Meja untuk Event Ini
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 6. Dynamic Menu Showcase with Quick Search */}
      <section
        id="menu-favorit"
        className="scroll-mt-24 border-t border-[#DCE7DD]/80 bg-gradient-to-b from-[#FDFCF6] via-white to-[#FDFCF6] py-10 sm:py-16"
      >
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5DF98] bg-[#FEF5D4] px-3.5 py-1 text-[11px] font-extrabold text-[#92400E] sm:text-xs">
                <UtensilsCrossed className="h-3.5 w-3.5" />
                Katalog Menu Real-Time
              </span>
              <h2 className="font-display mt-2.5 text-2xl font-extrabold tracking-tight text-[#1F3A2B] sm:text-3xl lg:text-4xl">
                {landing.menu_section_title}{" "}
                <span className="text-[#5D9668]">({menuItems.length})</span>
              </h2>
              <p className="mt-1.5 max-w-2xl text-xs text-[#5C7265] sm:text-sm">
                {landing.menu_section_subtitle}
              </p>
            </div>

            <Link
              href={`/m/${selectedSlug}/M12`}
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#5D9668] bg-[#E5F3E7] px-5 py-2.5 text-xs font-extrabold text-[#1F3A2B] shadow-2xs transition hover:bg-[#5D9668] hover:text-white"
            >
              <QrCode className="h-4 w-4" />
              <span>Buka Mode Pesan QR</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Search + Category Pills Bar */}
          <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-[#DCE7DD] bg-white p-3 shadow-xs sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-64 sm:shrink-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D9668]" />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => {
                  setMenuSearch(e.target.value);
                  setShowAllInCat(false);
                }}
                placeholder="Cari kopi, matcha, maranggi..."
                className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] py-2 pl-9 pr-8 text-xs font-semibold text-[#1F3A2B] placeholder:text-[#5C7265]/70 focus:border-[#5D9668] focus:bg-white focus:outline-none"
              />
              {menuSearch && (
                <button
                  type="button"
                  onClick={() => setMenuSearch("")}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C7265] hover:text-[#1F3A2B]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-1 gap-2 overflow-x-auto pb-1 sm:pb-0">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => {
                    setSelectedCategory(cat);
                    setMenuSearch("");
                    setShowAllInCat(false);
                  }}
                  className={`shrink-0 rounded-full border-2 px-3.5 py-1.5 text-xs font-bold transition sm:px-4 ${
                    selectedCategory === cat && !menuSearch
                      ? "border-[#5D9668] bg-[#5D9668] text-white shadow-2xs"
                      : "border-[#B8DABF]/80 bg-[#FDFCF6] text-[#1F3A2B] hover:bg-[#E5F3E7]"
                  }`}
                >
                  {cat === "Favorit" ? "⭐ Favorit & Signature" : cat}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid gap-3.5 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
            {loading
              ? Array.from({ length: 8 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-32 animate-pulse rounded-3xl border border-[#DCE7DD] bg-[#E5F3E7]/50 sm:h-72"
                  />
                ))
              : displayedMenu.map((item, idx) => {
                  const pastelCls = PASTEL_CARD_THEMES[idx % PASTEL_CARD_THEMES.length];
                  return (
                    <div
                      key={item.id}
                      className={`group flex flex-row gap-3.5 overflow-hidden rounded-3xl border-2 p-3 shadow-2xs transition duration-300 hover:-translate-y-1 hover:shadow-lg sm:flex-col sm:gap-0 sm:p-4 ${pastelCls}`}
                    >
                      {/* Thumbnail */}
                      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border-2 border-white bg-white shadow-xs sm:order-2 sm:mt-3.5 sm:h-40 sm:w-full">
                        <img
                          src={item.image_url}
                          alt={item.name}
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                        {item.is_best_seller && item.is_available && (
                          <span className="absolute left-2 top-2 inline-flex items-center gap-0.5 rounded-full bg-[#FEF5D4]/95 px-2 py-0.5 text-[9px] font-extrabold text-[#92400E] shadow-xs">
                            <Star className="h-2.5 w-2.5 fill-[#F59E0B] text-[#F59E0B]" />
                            Favorit
                          </span>
                        )}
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
                          <span className="tabular-nums shrink-0 rounded-full bg-[#EE6C4D] px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-xs sm:py-1 sm:text-xs">
                            {formatRp(item.price)}
                          </span>
                        </div>

                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#5C7265] sm:mt-1.5 sm:text-xs">
                          {item.description}
                        </p>

                        {/* Mobile bottom row */}
                        <div className="mt-auto flex items-center justify-between pt-2 text-[11px] sm:hidden">
                          <span className="truncate font-semibold text-[#477A52]">
                            {item.category}
                          </span>
                          <Link
                            href={`/m/${selectedSlug}/M12`}
                            className="shrink-0 rounded-full bg-white px-3 py-1 font-extrabold text-[#1F3A2B] shadow-2xs"
                          >
                            Pesan QR
                          </Link>
                        </div>
                      </div>

                      {/* Desktop bottom row */}
                      <div className="hidden items-center justify-between pt-3.5 text-xs sm:order-3 sm:flex">
                        <span className="truncate pr-2 text-[11px] font-bold text-[#477A52]">
                          {item.category}
                        </span>
                        <Link
                          href={`/m/${selectedSlug}/M12`}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#1F3A2B] shadow-2xs transition hover:bg-[#5D9668] hover:text-white"
                        >
                          <QrCode className="h-3 w-3" />
                          Pesan QR
                        </Link>
                      </div>
                    </div>
                  );
                })}
          </div>

          {!loading && displayedMenu.length === 0 && (
            <div className="mt-6 rounded-3xl border-2 border-dashed border-[#B8DABF] bg-white py-12 text-center">
              <p className="text-sm font-extrabold text-[#1F3A2B]">
                Menu &ldquo;{menuSearch}&rdquo; tidak ditemukan
              </p>
              <button
                type="button"
                onClick={() => {
                  setMenuSearch("");
                  setSelectedCategory("Favorit");
                }}
                className="mt-3 rounded-full bg-[#5D9668] px-5 py-2 text-xs font-extrabold text-white"
              >
                Tampilkan Menu Favorit
              </button>
            </div>
          )}

          {totalInCategory > limit && !showAllInCat && !menuSearch.trim() && (
            <div className="mt-8 text-center">
              <button
                onClick={() => setShowAllInCat(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#5D9668] bg-white px-7 py-3 text-xs font-extrabold text-[#1F3A2B] shadow-2xs transition hover:bg-[#5D9668] hover:text-white sm:w-auto"
              >
                <span>
                  Tampilkan Semua {totalInCategory} Menu di Kategori {selectedCategory}
                </span>
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 6B. Dynamic Cafe Facilities & Entertainment Section (Karaoke, Billiard, Meeting Room, etc.) */}
      {brand.modules.facilities && facilities.length > 0 && (
        <section
          id="fasilitas"
          className="scroll-mt-24 border-t border-[#DCE7DD] bg-gradient-to-b from-[#FDFCF6] to-[#E5F3E7]/45 px-4 py-12 sm:py-16"
        >
          <div className="mx-auto max-w-7xl">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-1 text-[11px] font-extrabold text-[#477A52] sm:text-xs">
                  <Mic2 className="h-3.5 w-3.5 text-[#EE6C4D]" />
                  Fasilitas &amp; Hiburan Kafe
                </span>
                <h2 className="font-display mt-2.5 text-2xl font-extrabold text-[#1F3A2B] sm:text-3xl lg:text-4xl">
                  Fasilitas Spesial di {landing.brand_name}
                </h2>
                <p className="mt-1.5 max-w-2xl text-xs text-[#5C7265] sm:text-sm">
                  Nikmati ruang karaoke privat dan berbagai fasilitas seru sambil memesan kopi &amp; hidangan favorit langsung dari ruangan.
                </p>
              </div>
              <Link
                href={`/booking?branch=${selectedSlug}`}
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#5D9668] bg-white px-4 py-2 text-xs font-extrabold text-[#1F3A2B] transition hover:bg-[#5D9668] hover:text-white"
              >
                <CalendarCheck className="h-3.5 w-3.5" />
                Reservasi Ruangan
              </Link>
            </div>

            <div className="mt-7 grid gap-5 lg:grid-cols-2">
              {facilities.map((fac) => (
                <article
                  key={fac.id}
                  className="group flex flex-col overflow-hidden rounded-3xl border-2 border-[#B8DABF] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-xl"
                >
                  {/* Facility Photo + Category & Price Badge */}
                  <div className="relative h-56 w-full overflow-hidden bg-[#1F3A2B] sm:h-64">
                    <img
                      src={fac.image_url}
                      alt={fac.name}
                      className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

                    <div className="absolute left-4 top-4 flex flex-wrap gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF5D4] px-3 py-1 text-[11px] font-extrabold text-[#92400E] shadow-xs">
                        <Mic2 className="h-3 w-3 text-[#EE6C4D]" />
                        {fac.category}
                      </span>
                      {fac.is_featured && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#EE6C4D] px-3 py-1 text-[11px] font-extrabold text-white shadow-xs">
                          <Sparkles className="h-3 w-3" />
                          Favorit
                        </span>
                      )}
                    </div>

                    <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-xl font-extrabold leading-tight text-white drop-shadow sm:text-2xl">
                          {fac.name}
                        </h3>
                        {fac.tagline && (
                          <p className="mt-0.5 text-xs font-semibold text-white/85">
                            {fac.tagline}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 rounded-2xl bg-[#EE6C4D] px-4 py-2 text-right text-white shadow-lg ring-2 ring-white/30">
                        <p className="text-[9px] font-bold uppercase tracking-wider text-white/90">
                          Mulai Dari
                        </p>
                        <p className="tabular-nums font-display text-lg font-extrabold leading-none">
                          {fac.base_price === 0 ? "Gratis" : formatRp(fac.base_price)}
                        </p>
                        <p className="mt-0.5 text-[10px] font-bold text-white/90">
                          {fac.pricing_unit}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Facility Details, Highlights & Price Packages */}
                  <div className="flex flex-1 flex-col p-5 sm:p-6">
                    <div className="flex flex-wrap gap-2 text-[11px] font-bold text-[#5C7265]">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E5F3E7] px-3 py-1 text-[#1F3A2B]">
                        <Users className="h-3.5 w-3.5 text-[#5D9668]" />
                        {fac.capacity_label}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF5D4] px-3 py-1 text-[#92400E]">
                        <Clock className="h-3.5 w-3.5" />
                        {fac.operating_hours}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F0FB] px-3 py-1 text-[#1D4ED8]">
                        <MapPin className="h-3.5 w-3.5" />
                        {fac.location_area}
                      </span>
                    </div>

                    {fac.description && (
                      <p className="mt-3 text-xs leading-relaxed text-[#5C7265] sm:text-sm">
                        {fac.description}
                      </p>
                    )}

                    {/* Highlights */}
                    {fac.highlights.length > 0 && (
                      <ul className="mt-3.5 grid gap-1.5 sm:grid-cols-2">
                        {fac.highlights.map((h, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-1.5 text-xs font-semibold text-[#1F3A2B]"
                          >
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5D9668]" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {/* Pricing Packages Table */}
                    {fac.packages.length > 0 && (
                      <div className="mt-4 rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3.5">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#477A52]">
                          Pilihan Paket &amp; Harga {fac.category}
                        </p>
                        <div className="mt-2 divide-y divide-[#DCE7DD]">
                          {fac.packages.map((pkg, pIdx) => (
                            <div
                              key={pIdx}
                              className="flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0"
                            >
                              <div>
                                <p className="font-extrabold text-[#1F3A2B]">{pkg.name}</p>
                                {pkg.duration_or_note && (
                                  <p className="text-[11px] text-[#5C7265]">
                                    {pkg.duration_or_note}
                                  </p>
                                )}
                              </div>
                              <span className="tabular-nums shrink-0 rounded-full bg-[#E5F3E7] px-3 py-1 text-xs font-extrabold text-[#1F3A2B]">
                                {pkg.price === 0 ? "Gratis" : formatRp(pkg.price)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {fac.is_bookable && (
                      <div className="mt-5 pt-1">
                        <Link
                          href={`/booking?branch=${selectedSlug}&facility=${encodeURIComponent(
                            fac.name
                          )}`}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#EE6C4D] px-5 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#DC5A3B] sm:text-sm"
                        >
                          <CalendarCheck className="h-4 w-4" />
                          Booking {fac.name}
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 7. Dynamic Story Section & 8. Branches Section */}
      {(landing.story_enabled || landing.branches_section_enabled) && (
        <section
          id="cabang"
          className="scroll-mt-24 border-t-2 border-[#B8DABF] bg-gradient-to-b from-[#E5F3E7] to-[#D9EEDC] px-4 py-12 sm:py-16"
        >
          <div className="mx-auto max-w-7xl space-y-8 sm:space-y-10">
            {landing.story_enabled && (
              <div className="grid items-center gap-6 rounded-3xl border-2 border-white bg-white p-5 shadow-md sm:p-7 lg:grid-cols-12 lg:gap-10 lg:p-9">
                <div className="lg:col-span-5">
                  <div className="overflow-hidden rounded-2xl border-2 border-[#B8DABF] shadow-sm">
                    <img
                      src={landing.story_image_url || "/images/pendopo/joglo-ceiling-real.jpg"}
                      alt={landing.story_title}
                      className="h-52 w-full object-cover transition duration-500 hover:scale-105 sm:h-60"
                    />
                  </div>
                  {landing.story_image_caption && (
                    <p className="mt-2.5 text-center text-[11px] font-semibold text-[#5C7265]">
                      {landing.story_image_caption}
                    </p>
                  )}
                </div>
                <div className="lg:col-span-7">
                  {landing.story_badge && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5DF98] bg-[#FEF5D4] px-3.5 py-1 text-[11px] font-extrabold text-[#92400E] sm:text-xs">
                      <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                      {landing.story_badge}
                    </span>
                  )}
                  <h2 className="font-display mt-3 text-2xl font-extrabold leading-tight text-[#1F3A2B] sm:text-3xl lg:text-4xl">
                    {landing.story_title}
                  </h2>
                  <p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-[#5C7265] sm:mt-4 sm:text-sm sm:leading-7">
                    {landing.story_body}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2.5">
                    <Link
                      href={`/booking?branch=${selectedSlug}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#5D9668] px-5 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#477A52]"
                    >
                      <CalendarCheck className="h-4 w-4" />
                      Reservasi Sekarang
                    </Link>
                    {landing.instagram_handle && (
                      <a
                        href={landing.instagram_url || "https://instagram.com"}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#B8DABF] bg-[#FDFCF6] px-5 py-2.5 text-xs font-extrabold text-[#1F3A2B] transition hover:bg-[#E5F3E7]"
                      >
                        <Instagram className="h-4 w-4 text-[#EE6C4D]" />
                        {landing.instagram_handle}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}

            {landing.branches_section_enabled && (
              <div>
                <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1 text-[11px] font-extrabold text-[#477A52] shadow-2xs">
                      <MapPin className="h-3.5 w-3.5" />
                      {isMultiBranch ? "Lokasi Cabang Kami" : "Lokasi Kafe Kami"}
                    </span>
                    <h3 className="font-display mt-2 text-xl font-extrabold text-[#1F3A2B] sm:text-2xl">
                      {isMultiBranch
                        ? `Kunjungi ${landing.brand_name} Terdekat`
                        : `Kunjungi ${landing.brand_name}`}
                    </h3>
                  </div>
                </div>

                <div
                  className={`grid gap-4 sm:gap-5 ${
                    isMultiBranch ? "md:grid-cols-3" : "grid-cols-1"
                  }`}
                >
                  {branches.map((b, i) => (
                    <div
                      key={b.id}
                      className="flex flex-col rounded-3xl border-2 border-white bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-display text-base font-extrabold text-[#1F3A2B] sm:text-lg">
                          {b.name}
                        </h4>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                            b.is_open
                              ? "bg-[#E5F3E7] text-[#2F855A]"
                              : "bg-[#FCE4E4] text-[#DC2626]"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              b.is_open ? "bg-[#2F855A]" : "bg-[#DC2626]"
                            }`}
                          />
                          {b.is_open ? "Buka" : "Tutup"}
                        </span>
                      </div>
                      <p className="mt-2 flex-1 text-xs leading-relaxed text-[#5C7265]">
                        {b.address}
                      </p>
                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#DCE7DD] pt-3.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#477A52]">
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{b.opening_hours}</span>
                        </span>
                        <Link
                          href={`/booking?branch=${b.slug}`}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-4 py-1.5 font-extrabold text-white shadow-2xs transition hover:brightness-95 ${
                            i % 2 === 0 ? "bg-[#EE6C4D]" : "bg-[#5D9668]"
                          }`}
                        >
                          Booking
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 8. Rich Public-Only Branded Footer */}
      <footer className="border-t-2 border-[#477A52] bg-[#1F3A2B] text-[#E5F3E7]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#5D9668] text-white">
                <Coffee className="h-5 w-5" />
              </div>
              <div>
                <p className="font-display text-lg font-extrabold text-white">
                  {landing.brand_name}
                </p>
                <p className="text-xs font-semibold text-[#B8DABF]">
                  {landing.brand_subtitle}
                </p>
              </div>
            </div>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-[#E5F3E7]/80">
              {landing.hero_description}
            </p>
          </div>

          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#FEF5D4]">
              Navigasi Cepat
            </p>
            <ul className="mt-3 space-y-2 text-xs font-semibold">
              <li>
                <a href="#menu-favorit" className="transition hover:text-white">
                  Buku Menu ({menuItems.length || 109})
                </a>
              </li>
              {landing.gallery_enabled && (
                <li>
                  <a href="#suasana" className="transition hover:text-white">
                    Galeri Suasana
                  </a>
                </li>
              )}
              {events.length > 0 && (
                <li>
                  <a href="#event" className="transition hover:text-white">
                    Agenda Event &amp; Live Music ({events.length})
                  </a>
                </li>
              )}
              <li>
                <Link href={`/booking?branch=${selectedSlug}`} className="transition hover:text-white">
                  Reservasi Meja Online
                </Link>
              </li>
              <li>
                <Link href={`/m/${selectedSlug}/M12`} className="transition hover:text-white">
                  Pesan Menu via QR
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#FEF5D4]">
              Jam &amp; Sosial Media
            </p>
            <div className="mt-3 space-y-2 text-xs">
              <p className="inline-flex items-center gap-1.5 font-semibold">
                <Clock className="h-3.5 w-3.5 text-[#B8DABF]" />
                {activeBranch?.opening_hours || "Setiap Hari, 08:00 - 22:00 WIB"}
              </p>
              <p className="inline-flex items-start gap-1.5 text-[#E5F3E7]/85">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B8DABF]" />
                <span>{activeBranch?.address || "Jl. Veteran / Sadang No.15, Purwakarta"}</span>
              </p>
              {landing.instagram_handle && (
                <a
                  href={landing.instagram_url || "https://instagram.com"}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 font-bold text-white transition hover:bg-white/20"
                >
                  <Instagram className="h-3.5 w-3.5 text-[#FEF5D4]" />
                  {landing.instagram_handle}
                </a>
              )}
            </div>
          </div>
        </div>

        {landing.footer_copyright && (
          <div className="border-t border-white/10 bg-[#172D21] px-4 py-4 pb-24 text-center text-xs font-semibold text-[#B8DABF] md:pb-4">
            {landing.footer_copyright}
          </div>
        )}
      </footer>

      {/* Mobile Full-Screen Photo Lightbox (Tap any cafe photo to inspect clearly) */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/15 bg-[#1F3A2B] text-white shadow-2xl"
          >
            <div className="relative">
              <img
                src={lightboxPhoto.src}
                alt={lightboxPhoto.title}
                className="max-h-[55vh] w-full object-cover"
              />
              <button
                type="button"
                aria-label="Tutup foto"
                onClick={() => setLightboxPhoto(null)}
                className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-xs"
              >
                <X className="h-4 w-4" />
              </button>
              {lightboxPhoto.tag && (
                <span className="absolute bottom-3 left-3 rounded-full bg-white/95 px-3 py-1 text-[11px] font-extrabold text-[#1F3A2B]">
                  {lightboxPhoto.tag}
                </span>
              )}
            </div>
            <div className="p-5">
              <h3 className="font-display text-lg font-extrabold text-white">
                {lightboxPhoto.title}
              </h3>
              {lightboxPhoto.desc && (
                <p className="mt-1.5 text-xs leading-relaxed text-[#E5F3E7]">
                  {lightboxPhoto.desc}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/booking?branch=${selectedSlug}`}
                  onClick={() => setLightboxPhoto(null)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-2.5 text-xs font-extrabold text-white"
                >
                  <CalendarCheck className="h-4 w-4" />
                  Booking Area Ini
                </Link>
                <a
                  href="#menu-favorit"
                  onClick={() => setLightboxPhoto(null)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/15 px-4 py-2.5 text-xs font-bold text-white"
                >
                  Lihat Menu
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Native-Feel Bottom Exploration Dock (md:hidden, zero overlap with content) */}
      <nav
        aria-label="Navigasi Cepat Ponsel"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#DCE7DD] bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-6px_24px_-8px_rgba(31,58,43,0.16)] backdrop-blur-lg md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1 text-[10px] font-bold text-[#5C7265]">
          <a
            href="#galeri"
            className="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
          >
            <Camera className="h-4 w-4 text-[#477A52]" />
            <span>Suasana</span>
          </a>
          <a
            href="#menu-favorit"
            className="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
          >
            <UtensilsCrossed className="h-4 w-4 text-[#477A52]" />
            <span>Menu</span>
          </a>
          <Link
            href={`/m/${selectedSlug}/M12`}
            className="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
          >
            <QrCode className="h-4 w-4 text-[#477A52]" />
            <span>Pesan QR</span>
          </Link>
          <Link
            href={`/booking?branch=${selectedSlug}`}
            className="flex flex-col items-center justify-center gap-1 rounded-xl bg-[#EE6C4D] py-1.5 text-white shadow-xs"
          >
            <CalendarCheck className="h-4 w-4" />
            <span>Booking</span>
          </Link>
        </div>
      </nav>

      {/* Desktop & Tablet Floating Bottom-Right Booking Cepat Widget */}
      {landing.booking_widget_enabled && (
        <div className="fixed bottom-6 right-6 z-40 hidden md:block">
          {quickBookOpen ? (
            <div className="w-[calc(100vw-2rem)] max-w-[320px] overflow-hidden rounded-3xl border-2 border-[#B8DABF] bg-white shadow-2xl">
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
              className="group inline-flex items-center gap-2 rounded-full border-2 border-white bg-[#EE6C4D] px-4 py-3 text-xs font-extrabold text-white shadow-xl shadow-[#EE6C4D]/30 transition hover:-translate-y-0.5 hover:bg-[#DC5A3B] sm:px-5 sm:py-3.5 sm:text-sm"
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
