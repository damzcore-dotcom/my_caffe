"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  Clock,
  Coffee,
  Film,
  LogOut,
  Maximize2,
  Minimize2,
  QrCode,
  Sparkles,
  Star,
  Zap,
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
  CafeEvent,
  DisplayVideoItem,
  LandingPageConfig,
  Order,
  PublicMenuItem,
  Tenant,
} from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { CafeBrandLogo } from "@/components/CafeBrandLogo";
import { useCafeBrand } from "@/lib/brand";

interface DisplayBoardPageSlide {
  category: string;
  pageInCategory: number;
  totalPagesInCategory: number;
  items: PublicMenuItem[];
}

export default function CustomerMenuDisplayBoardPage() {
  return (
    <StaffGuard
      allowedRoles={["display", "cashier", "branch_manager", "owner"]}
      areaName="Layar Display Menu TV"
    >
      {(_session, logout) => <DisplayBoardContent onLogout={logout} />}
    </StaffGuard>
  );
}

function DisplayBoardContent({ onLogout }: { onLogout: () => void }) {
  const brand = useCafeBrand();
  const [branch, setBranch] = useState<Branch | null>(null);
  const [promoText, setPromoText] = useState<string>(
    "PROMO PENDOPO COFFEE PURWAKARTA: Kode BOTANI15 Diskon 15% QR Order & PENDOPO20K Happy Hour Sore!"
  );
  const [brandName, setBrandName] = useState<string>("Pendopo Coffee");
  const [brandSubtitle, setBrandSubtitle] = useState<string>(
    "Purwakarta • #TimelessCoffee"
  );
  const [categories, setCategories] = useState<string[]>([]);
  const [menuItems, setMenuItems] = useState<PublicMenuItem[]>([]);
  const [events, setEvents] = useState<CafeEvent[]>([]);
  const [readyOrders, setReadyOrders] = useState<Order[]>([]);

  // Centrally controlled from Admin Settings (/dashboard/settings)
  const [intervalSec, setIntervalSec] = useState<number>(6);
  const [itemsPerPage, setItemsPerPage] = useState<4 | 6>(6);
  const [displayMode, setDisplayMode] = useState<
    "menu_only" | "video_and_menu" | "video_fullscreen"
  >("menu_only");
  const [videoMuted, setVideoMuted] = useState<boolean>(true);
  const [videos, setVideos] = useState<DisplayVideoItem[]>([]);

  const [spotlightIdx, setSpotlightIdx] = useState<number>(0);
  const [boardSlideIdx, setBoardSlideIdx] = useState<number>(0);
  const [videoIdx, setVideoIdx] = useState<number>(0);
  const [fullscreenShowingVideo, setFullscreenShowingVideo] = useState<boolean>(true);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [nowClock, setNowClock] = useState<string>("");

  const loadDisplayData = useCallback(async () => {
    try {
      const [menuRes, landingRes, ordersRes, eventsRes] = await Promise.all([
        apiFetch<{
          tenant?: Tenant;
          branch?: Branch;
          categories: string[];
          items: PublicMenuItem[];
        }>(`/public/${DEFAULT_CAFE_SLUG}/purwakarta/menu`),
        apiFetch<LandingPageConfig>(`/public/${DEFAULT_CAFE_SLUG}/landing`).catch(
          () => null
        ),
        authFetch<Order[]>(`/branches/${BRANCH_KEMANG_ID}/orders?status=ready`).catch(
          () => []
        ),
        apiFetch<CafeEvent[]>(`/public/${DEFAULT_CAFE_SLUG}/events`).catch(() => []),
      ]);

      if (menuRes.tenant) {
        if (menuRes.tenant.display_slide_seconds) {
          setIntervalSec(
            Math.max(3, Math.min(30, menuRes.tenant.display_slide_seconds))
          );
        }
        if (menuRes.tenant.display_items_per_page) {
          setItemsPerPage(menuRes.tenant.display_items_per_page <= 4 ? 4 : 6);
        }
        if (menuRes.tenant.display_mode) {
          setDisplayMode(menuRes.tenant.display_mode);
        }
        if (typeof menuRes.tenant.display_video_muted === "boolean") {
          setVideoMuted(menuRes.tenant.display_video_muted);
        }
        if (Array.isArray(menuRes.tenant.display_videos)) {
          setVideos(menuRes.tenant.display_videos);
        }
      }
      if (menuRes.branch) setBranch(menuRes.branch);
      setCategories(menuRes.categories);
      setMenuItems(menuRes.items);
      setReadyOrders(ordersRes);
      setEvents(eventsRes);

      if (landingRes) {
        if (landingRes.brand_name) setBrandName(landingRes.brand_name);
        if (landingRes.brand_subtitle) setBrandSubtitle(landingRes.brand_subtitle);
        if (landingRes.promo_bar_enabled && landingRes.promo_bar_text) {
          setPromoText(landingRes.promo_bar_text);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadDisplayData();
    const ws = new WebSocket(`${getWsBase()}/ws/branches/${BRANCH_KEMANG_ID}`);
    ws.onmessage = () => loadDisplayData();
    const poll = setInterval(() => loadDisplayData(), 30_000);
    return () => {
      ws.close();
      clearInterval(poll);
    };
  }, [loadDisplayData]);

  // Live Clock
  useEffect(() => {
    const tick = () => {
      setNowClock(
        new Date().toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    };
    tick();
    const t = setInterval(tick, 10_000);
    return () => clearInterval(t);
  }, []);

  const activeVideos = useMemo(
    () => videos.filter((v) => v.is_active && v.video_url.trim().length > 0),
    [videos]
  );
  const hasActiveVideos = activeVideos.length > 0;
  const currentVideo =
    hasActiveVideos ? activeVideos[videoIdx % activeVideos.length] : null;

  // Featured Spotlight list (available best-sellers first, then remaining available items)
  const spotlightPool = useMemo(() => {
    const avail = menuItems.filter((i) => i.is_available);
    const best = avail.filter((i) => i.is_best_seller);
    const rest = avail.filter((i) => !i.is_best_seller);
    return [...best, ...rest];
  }, [menuItems]);

  // Paginated non-clipping slides covering ALL items of EVERY category cleanly!
  const boardSlides = useMemo<DisplayBoardPageSlide[]>(() => {
    const slides: DisplayBoardPageSlide[] = [];
    for (const cat of categories) {
      const catItems = menuItems.filter((m) => m.category === cat);
      if (catItems.length === 0) continue;
      const totalPages = Math.ceil(catItems.length / itemsPerPage);
      for (let p = 0; p < totalPages; p++) {
        slides.push({
          category: cat,
          pageInCategory: p + 1,
          totalPagesInCategory: totalPages,
          items: catItems.slice(p * itemsPerPage, (p + 1) * itemsPerPage),
        });
      }
    }
    return slides;
  }, [categories, menuItems, itemsPerPage]);

  // Smooth Spotlight Carousel Rotation + Progress Bar
  useEffect(() => {
    if (spotlightPool.length === 0) return;
    const stepMs = 100;
    const totalMs = intervalSec * 1000;
    let elapsed = 0;

    const timer = setInterval(() => {
      elapsed += stepMs;
      setProgressPct(Math.min(100, (elapsed / totalMs) * 100));
      if (elapsed >= totalMs) {
        elapsed = 0;
        setProgressPct(0);
        setSpotlightIdx((prev) => (prev + 1) % spotlightPool.length);
      }
    }, stepMs);

    return () => clearInterval(timer);
  }, [intervalSec, spotlightPool.length]);

  // Smooth Right-Board Auto-Pagination across ALL menu pages
  useEffect(() => {
    if (boardSlides.length <= 1) return;
    const timer = setInterval(() => {
      setBoardSlideIdx((prev) => (prev + 1) % boardSlides.length);
    }, Math.max(5, intervalSec + 2) * 1000);
    return () => clearInterval(timer);
  }, [intervalSec, boardSlides.length]);

  // In video_fullscreen mode, after showing the Menu Board for 2 slide intervals, return to Full-Screen Video
  useEffect(() => {
    if (displayMode !== "video_fullscreen" || !hasActiveVideos) return;
    if (fullscreenShowingVideo) return;
    const timer = setTimeout(() => {
      setFullscreenShowingVideo(true);
    }, Math.max(10, intervalSec * 2) * 1000);
    return () => clearTimeout(timer);
  }, [displayMode, hasActiveVideos, fullscreenShowingVideo, intervalSec]);

  function handleVideoEnded() {
    if (activeVideos.length > 1) {
      setVideoIdx((prev) => (prev + 1) % activeVideos.length);
    }
    if (displayMode === "video_fullscreen") {
      // Alternate cleanly to Menu Board after finishing each video
      setFullscreenShowingVideo(false);
    }
  }

  const currentSpotlight =
    spotlightPool[spotlightIdx % Math.max(1, spotlightPool.length)] || null;
  const currentSlide =
    boardSlides[boardSlideIdx % Math.max(1, boardSlides.length)] || null;

  function toggleFullscreen() {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen?.()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document
        .exitFullscreen?.()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  }

  const taxCaption =
    branch?.pbjt_borne_by === "cafe" && branch?.service_borne_by === "cafe"
      ? "Harga Nett (Sudah Termasuk Pajak & Service)"
      : branch?.pbjt_borne_by === "cafe"
      ? "Harga Sudah Termasuk Pajak PBJT"
      : branch?.service_borne_by === "cafe"
      ? "Bebas Service Charge • Belum termasuk PBJT"
      : `Belum termasuk Service ${(branch?.service_charge_bps ?? 500) / 100}% & PBJT ${
          (branch?.pbjt_rate_bps ?? 1000) / 100
        }%`;

  const showFullscreenVideoNow =
    displayMode === "video_fullscreen" &&
    hasActiveVideos &&
    fullscreenShowingVideo &&
    currentVideo !== null;

  const showSplitVideoLeft =
    displayMode === "video_and_menu" && hasActiveVideos && currentVideo !== null;

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#13261C] text-[#FDFCF6] lg:h-screen lg:overflow-hidden">
      {/* Broadcast-Grade Clean TV Header */}
      <header className="shrink-0 border-b border-white/10 bg-[#1F3A2B] px-4 py-2.5 shadow-md sm:px-5">
        <div className="mx-auto flex max-w-[1840px] flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <CafeBrandLogo
              logoUrl={brand.logo_url}
              cafeName={brand.name || brandName}
              size="md"
              variant="matcha"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display truncate text-lg font-extrabold tracking-tight text-white sm:text-2xl">
                  {brand.name || brandName}
                </h1>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FEF5D4] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1F3A2B]">
                  <Sparkles className="h-3 w-3 text-[#D97706]" />
                  Menu Display
                </span>
              </div>
              <p className="truncate text-[11px] font-semibold text-white/75">
                {brandSubtitle} • {taxCaption}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="tabular-nums inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/25 px-3.5 py-2 text-sm font-extrabold text-[#FEF5D4]">
              <Clock className="h-4 w-4 text-[#EE6C4D]" />
              {nowClock || "--:--"} WIB
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              title="Mode Layar Penuh TV"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">
                {isFullscreen ? "Keluar Full" : "Layar Penuh"}
              </span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              title="Keluar Akun Display"
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 p-2 text-xs font-bold text-white/80 transition hover:bg-[#DC2626] hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area: Either Full-Screen Cinematic Product Video OR Split Video/Photo + Live Price Board */}
      {showFullscreenVideoNow && currentVideo ? (
        <main className="relative flex flex-1 min-h-0 w-full overflow-hidden bg-black">
          <video
            key={currentVideo.id}
            src={currentVideo.video_url}
            autoPlay
            muted={videoMuted}
            playsInline
            loop={false}
            onEnded={handleVideoEnded}
            onError={handleVideoEnded}
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />

          <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-[1840px] flex-wrap items-end justify-between gap-4 p-6 sm:p-10">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF5D4] px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#1F3A2B] shadow-md">
                <Film className="h-3.5 w-3.5 text-[#EE6C4D]" />
                {currentVideo.badge_text || "VIDEO PRODUK"} •{" "}
                {(videoIdx % activeVideos.length) + 1}/{activeVideos.length}
              </span>
              <h2 className="font-display mt-3 text-3xl font-extrabold leading-tight text-white drop-shadow-md sm:text-5xl">
                {currentVideo.title}
              </h2>
              {currentVideo.subtitle && (
                <p className="mt-2 text-base font-medium text-white/85 drop-shadow sm:text-lg">
                  {currentVideo.subtitle}
                </p>
              )}
            </div>

            {currentVideo.price_label && (
              <div className="rounded-3xl bg-[#EE6C4D] px-7 py-4 text-white shadow-2xl ring-4 ring-white/30">
                <p className="text-xs font-bold uppercase tracking-wider text-white/90">
                  Harga Spesial
                </p>
                <p className="tabular-nums font-display text-3xl font-extrabold leading-none sm:text-4xl">
                  {currentVideo.price_label}
                </p>
              </div>
            )}
          </div>
        </main>
      ) : (
        <main className="mx-auto grid w-full max-w-[1840px] flex-1 min-h-0 gap-4 p-4 sm:gap-5 sm:p-5 lg:grid-cols-12">
          {/* LEFT (5 cols): Either Custom Product Video Player OR Photo Menu Spotlight */}
          <section className="relative flex min-h-0 flex-col overflow-hidden rounded-3xl border-2 border-white/15 bg-[#1F3A2B] shadow-2xl lg:col-span-5">
            {showSplitVideoLeft && currentVideo ? (
              <div className="relative flex flex-1 min-h-0 flex-col bg-black">
                <video
                  key={currentVideo.id}
                  src={currentVideo.video_url}
                  autoPlay
                  muted={videoMuted}
                  playsInline
                  loop={activeVideos.length === 1}
                  onEnded={handleVideoEnded}
                  onError={handleVideoEnded}
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-black/30" />

                <div className="absolute left-4 right-4 top-4 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF5D4] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#1F3A2B] shadow-md">
                    <Film className="h-3.5 w-3.5 text-[#EE6C4D]" />
                    {currentVideo.badge_text || "VIDEO PRODUK"}
                  </span>
                  <span className="rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-extrabold text-white backdrop-blur-xs">
                    Video {(videoIdx % activeVideos.length) + 1} / {activeVideos.length}
                  </span>
                </div>

                <div className="absolute inset-x-0 bottom-0 p-5">
                  <div className="flex items-end justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display line-clamp-2 text-2xl font-extrabold leading-tight text-white drop-shadow sm:text-3xl">
                        {currentVideo.title}
                      </h2>
                      {currentVideo.subtitle && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-white/85 sm:text-sm">
                          {currentVideo.subtitle}
                        </p>
                      )}
                    </div>
                    {currentVideo.price_label && (
                      <div className="shrink-0 rounded-2xl bg-[#EE6C4D] px-4 py-2.5 text-white shadow-xl ring-2 ring-white/40">
                        <p className="text-[9px] font-bold uppercase tracking-wider text-white/90">
                          Harga
                        </p>
                        <p className="tabular-nums font-display text-xl font-extrabold leading-none sm:text-2xl">
                          {currentVideo.price_label}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="h-1.5 w-full shrink-0 bg-black/30">
                  <div
                    className="h-full bg-gradient-to-r from-[#FEF5D4] via-[#EE6C4D] to-[#5D9668] transition-all duration-100"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {currentSpotlight ? (
                  <div className="flex flex-1 min-h-0 flex-col p-4 sm:p-5">
                    <div className="flex shrink-0 items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5F3E7] px-3.5 py-1 text-xs font-extrabold text-[#1F3A2B]">
                        {currentSpotlight.category}
                      </span>
                      {currentSpotlight.is_best_seller && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF5D4] px-3 py-1 text-xs font-extrabold text-[#92400E]">
                          <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                          REKOMENDASI FAVORIT
                        </span>
                      )}
                    </div>

                    <div className="relative mt-3.5 flex-1 min-h-0 overflow-hidden rounded-3xl border-4 border-white/15 bg-black/30 shadow-xl">
                      <img
                        key={currentSpotlight.id}
                        src={currentSpotlight.image_url}
                        alt={currentSpotlight.name}
                        className="h-full w-full object-cover transition duration-700"
                      />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                      <div className="absolute bottom-3.5 right-3.5 rounded-2xl bg-[#EE6C4D] px-5 py-2.5 text-white shadow-xl ring-2 ring-white/40">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-white/90">
                          Harga
                        </p>
                        <p className="tabular-nums font-display text-2xl font-extrabold leading-none sm:text-3xl">
                          {formatRp(currentSpotlight.price)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3.5 shrink-0">
                      <h2 className="font-display line-clamp-1 text-2xl font-extrabold leading-tight text-white sm:text-3xl">
                        {currentSpotlight.name}
                      </h2>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-white/80 sm:text-sm">
                        {currentSpotlight.description}
                      </p>

                      <div className="mt-3 flex items-center justify-between border-t border-white/15 pt-2.5 text-[11px] font-bold text-white/75">
                        <span>
                          Sorotan{" "}
                          <strong className="tabular-nums text-white">
                            {(spotlightIdx % Math.max(1, spotlightPool.length)) + 1} /{" "}
                            {spotlightPool.length}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[#FEF5D4]">
                          <Sparkles className="h-3.5 w-3.5" />
                          Tersedia Hari Ini • Pesan di Kasir / QR
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-1 items-center justify-center p-10 text-sm text-white/75">
                    Memuat katalog menu...
                  </div>
                )}
              </>
            )}
          </section>

          {/* RIGHT (7 cols): Non-Scrolling Paginated Price Board */}
          <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl border-2 border-white/15 bg-[#FDFCF6] p-4 text-[#1F3A2B] shadow-2xl sm:p-5 lg:col-span-7">
            <div className="flex shrink-0 items-end justify-between gap-3 border-b-2 border-[#E5F3E7] pb-3">
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#5D9668]">
                  Daftar Menu &amp; Harga Live • Slide{" "}
                  {(boardSlideIdx % Math.max(1, boardSlides.length)) + 1} dari{" "}
                  {Math.max(1, boardSlides.length)}
                </p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                  <h2 className="font-display truncate text-2xl font-extrabold text-[#1F3A2B] sm:text-3xl">
                    {currentSlide?.category || "Buku Menu"}
                  </h2>
                  {currentSlide && currentSlide.totalPagesInCategory > 1 && (
                    <span className="rounded-full bg-[#E5F3E7] px-2.5 py-0.5 text-[11px] font-extrabold text-[#477A52]">
                      Bagian {currentSlide.pageInCategory}/{currentSlide.totalPagesInCategory}
                    </span>
                  )}
                </div>
              </div>

              <div className="hidden items-center gap-1.5 pb-1 sm:flex">
                {categories.slice(0, 12).map((cat) => (
                  <span
                    key={cat}
                    className={`h-2 rounded-full transition-all ${
                      cat === currentSlide?.category
                        ? "w-7 bg-[#5D9668]"
                        : "w-2 bg-[#B8DABF]"
                    }`}
                  />
                ))}
              </div>
            </div>

            <div
              className={`mt-3.5 grid flex-1 min-h-0 grid-cols-1 gap-3 sm:grid-cols-2 ${
                itemsPerPage === 4 ? "sm:grid-rows-2" : "sm:grid-rows-3"
              }`}
            >
              {(currentSlide?.items || []).map((item) => {
                const isHighlighted = !showSplitVideoLeft && currentSpotlight?.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`flex min-h-0 items-center gap-3.5 overflow-hidden rounded-2xl border-2 px-3.5 py-2.5 transition ${
                      isHighlighted
                        ? "border-[#EE6C4D] bg-[#FEF5D4]/80 shadow-md"
                        : "border-[#DCE7DD] bg-white"
                    } ${!item.is_available ? "opacity-45 grayscale" : ""}`}
                  >
                    <div
                      className={`relative shrink-0 overflow-hidden rounded-2xl border border-[#DCE7DD] bg-[#E5F3E7] ${
                        itemsPerPage === 4 ? "h-24 w-24" : "h-16 w-16 sm:h-20 sm:w-20"
                      }`}
                    >
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                      {!item.is_available && (
                        <span className="absolute inset-0 flex items-center justify-center bg-[#1F3A2B]/85 text-[10px] font-extrabold text-white">
                          HABIS
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`font-display line-clamp-1 font-extrabold text-[#1F3A2B] ${
                            itemsPerPage === 4 ? "text-lg sm:text-xl" : "text-sm sm:text-base"
                          }`}
                        >
                          {item.name}
                        </p>
                        {item.is_best_seller && (
                          <Star className="mt-0.5 h-4 w-4 shrink-0 fill-[#F59E0B] text-[#F59E0B]" />
                        )}
                      </div>
                      <p
                        className={`mt-0.5 text-[#5C7265] ${
                          itemsPerPage === 4
                            ? "line-clamp-2 text-xs sm:text-sm"
                            : "line-clamp-1 text-[11px] sm:text-xs"
                        }`}
                      >
                        {item.description}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <p
                          className={`tabular-nums font-extrabold text-[#EE6C4D] ${
                            itemsPerPage === 4 ? "text-xl sm:text-2xl" : "text-base sm:text-lg"
                          }`}
                        >
                          {formatRp(item.price)}
                        </p>
                        {item.is_available &&
                          item.stock_portion !== null &&
                          item.stock_portion !== undefined &&
                          item.stock_portion <= 5 && (
                            <span className="rounded-full bg-[#FEF5D4] px-2 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                              Sisa {item.stock_portion}
                            </span>
                          )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </main>
      )}

      {/* Bottom Live Ready-Orders + Promo & Event Running Ticker */}
      <footer className="shrink-0 border-t border-white/10 bg-black/45">
        {readyOrders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#1F3A2B] px-5 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EE6C4D] px-3 py-1 font-extrabold text-white">
              <Bell className="h-3.5 w-3.5 animate-bounce" />
              PESANAN SIAP DIAMBIL:
            </span>
            <div className="flex flex-wrap gap-2">
              {readyOrders.slice(0, 6).map((ord) => (
                <span
                  key={ord.id}
                  className="rounded-xl border border-white/20 bg-black/30 px-3 py-1 font-extrabold text-[#FEF5D4]"
                >
                  {ord.order_number} • {ord.table_label || "Take Away"}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-4 px-5 py-2.5">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#FEF5D4] px-3 py-1 text-[11px] font-extrabold text-[#92400E]">
            <Zap className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
            INFO PROMO
          </span>

          <div className="relative flex-1 overflow-hidden">
            <div className="animate-marquee whitespace-nowrap text-xs font-bold text-white/90">
              <span className="pr-16">
                ✨ {promoText}
                {events.length > 0
                  ? ` • 🎵 EVENT MENDATANG: ${events
                      .map((e) => `${e.title} (${e.event_date} ${e.event_time})`)
                      .join("  |  ")}`
                  : ""}
              </span>
              <span className="pr-16">
                ✨ {promoText}
                {events.length > 0
                  ? ` • 🎵 EVENT MENDATANG: ${events
                      .map((e) => `${e.title} (${e.event_date} ${e.event_time})`)
                      .join("  |  ")}`
                  : ""}
              </span>
            </div>
          </div>

          <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-extrabold text-white/85 md:inline-flex">
            <QrCode className="h-3.5 w-3.5 text-[#FEF5D4]" />
            Scan QR di Meja • Pesan Tanpa Antre
          </span>
        </div>
      </footer>
    </div>
  );
}
