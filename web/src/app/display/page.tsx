"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  QrCode,
  Sparkles,
  Star,
  Zap,
} from "lucide-react";
import {
  apiFetch,
  BRANCH_KEMANG_ID,
  DEFAULT_CAFE_SLUG,
  formatRp,
  WS_BASE,
} from "@/lib/api";
import type {
  Branch,
  CafeEvent,
  LandingPageConfig,
  Order,
  PublicMenuItem,
} from "@/lib/types";

export default function CustomerMenuDisplayBoardPage() {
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

  // Slideshow controls
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [intervalSec, setIntervalSec] = useState<number>(6);
  const [spotlightIdx, setSpotlightIdx] = useState<number>(0);
  const [catPageIdx, setCatPageIdx] = useState<number>(0);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [nowClock, setNowClock] = useState<string>("");

  const loadDisplayData = useCallback(async () => {
    try {
      const [menuRes, landingRes, ordersRes, eventsRes] = await Promise.all([
        apiFetch<{ branch?: Branch; categories: string[]; items: PublicMenuItem[] }>(
          `/public/${DEFAULT_CAFE_SLUG}/purwakarta/menu`
        ),
        apiFetch<LandingPageConfig>(`/public/${DEFAULT_CAFE_SLUG}/landing`).catch(
          () => null
        ),
        apiFetch<Order[]>(`/branches/${BRANCH_KEMANG_ID}/orders?status=ready`).catch(
          () => []
        ),
        apiFetch<CafeEvent[]>(`/public/${DEFAULT_CAFE_SLUG}/events`).catch(() => []),
      ]);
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
    // 1. Instant real-time sync via WebSocket whenever menu/event/promo/order changes
    const ws = new WebSocket(`${WS_BASE}/ws/branches/${BRANCH_KEMANG_ID}`);
    ws.onmessage = () => loadDisplayData();
    // 2. Fallback auto-refresh every 30s so unattended TV screens always stay synced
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
    const t = setInterval(tick, 10000);
    return () => clearInterval(t);
  }, []);

  // Featured Spotlight list (available best-sellers first, then remaining available items)
  const spotlightPool = useMemo(() => {
    const avail = menuItems.filter((i) => i.is_available);
    const best = avail.filter((i) => i.is_best_seller);
    const rest = avail.filter((i) => !i.is_best_seller);
    return [...best, ...rest];
  }, [menuItems]);

  // Smooth Spotlight Carousel Rotation + Progress Bar
  useEffect(() => {
    if (!isPlaying || spotlightPool.length === 0) return;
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
  }, [isPlaying, intervalSec, spotlightPool.length]);

  // Independent Category Board Auto-Rotation (every 10 seconds)
  useEffect(() => {
    if (!isPlaying || categories.length === 0) return;
    const timer = setInterval(() => {
      setCatPageIdx((prev) => (prev + 1) % categories.length);
    }, Math.max(8, intervalSec + 4) * 1000);
    return () => clearInterval(timer);
  }, [isPlaying, intervalSec, categories.length]);

  const currentSpotlight =
    spotlightPool[spotlightIdx % Math.max(1, spotlightPool.length)] || null;
  const currentCategory = categories[catPageIdx % Math.max(1, categories.length)] || "";
  const currentCategoryItems = useMemo(
    () => menuItems.filter((m) => m.category === currentCategory).slice(0, 10),
    [menuItems, currentCategory]
  );

  function toggleFullscreen() {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }

  const taxCaption =
    branch?.pbjt_borne_by === "cafe" && branch?.service_borne_by === "cafe"
      ? "Harga Nett (Sudah Termasuk Pajak & Service)"
      : branch?.pbjt_borne_by === "cafe"
      ? "Harga Sudah Termasuk Pajak PBJT"
      : branch?.service_borne_by === "cafe"
      ? "Bebas Service Charge • Belum termasuk PBJT"
      : `Belum termasuk Service ${(branch?.service_charge_bps ?? 500) / 100}% & PBJT ${(branch?.pbjt_rate_bps ?? 1000) / 100}%`;

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#13261C] text-[#FDFCF6] lg:h-screen lg:overflow-hidden">
      {/* Top Digital Signage Header */}
      <header className="shrink-0 border-b border-[#2F5740] bg-gradient-to-r from-[#1A3527] via-[#244935] to-[#1A3527] px-5 py-3 shadow-md">
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#5D9668] to-[#477A52] text-white shadow-md ring-2 ring-[#FEF5D4]/30">
              <Coffee className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                  {brandName}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF5D4] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1F3A2B]">
                  <Sparkles className="h-3 w-3 text-[#D97706]" />
                  Menu Display
                </span>
              </div>
              <p className="text-xs font-semibold text-[#B8DABF]">
                {brandSubtitle} • {taxCaption}
              </p>
            </div>
          </div>

          {/* Right: Live Clock + Discreet TV Playback Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-[#366349] bg-[#13261C]/80 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setProgressPct(0);
                  setSpotlightIdx(
                    (prev) =>
                      (prev - 1 + Math.max(1, spotlightPool.length)) %
                      Math.max(1, spotlightPool.length)
                  );
                }}
                title="Menu Sebelumnya"
                className="rounded-lg p-1.5 text-[#B8DABF] hover:bg-white/10 hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                title={isPlaying ? "Jeda Slide" : "Putar Slide"}
                className="inline-flex items-center gap-1 rounded-lg bg-[#5D9668] px-2.5 py-1.5 text-white hover:bg-[#477A52]"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? "Berjalan" : "Dijeda"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProgressPct(0);
                  setSpotlightIdx((prev) => (prev + 1) % Math.max(1, spotlightPool.length));
                }}
                title="Menu Berikutnya"
                className="rounded-lg p-1.5 text-[#B8DABF] hover:bg-white/10 hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <select
              aria-label="Kecepatan Slide"
              value={intervalSec}
              onChange={(e) => setIntervalSec(Number(e.target.value))}
              className="rounded-xl border border-[#366349] bg-[#13261C] px-2.5 py-2 text-xs font-bold text-[#FEF5D4] focus:outline-none"
            >
              <option value={4}>Cepat (4 dtk)</option>
              <option value={6}>Normal (6 dtk)</option>
              <option value={10}>Santai (10 dtk)</option>
            </select>

            <div className="tabular-nums inline-flex items-center gap-1.5 rounded-xl border border-[#366349] bg-[#13261C] px-3 py-2 text-sm font-extrabold text-[#FEF5D4]">
              <Clock className="h-4 w-4 text-[#EE6C4D]" />
              {nowClock || "--:--"} WIB
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              title="Layar Penuh untuk TV / Monitor Kasir"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#DC5A3B]"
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
          </div>
        </div>
      </header>

      {/* Main Split-Screen TV Signage Board */}
      <main className="mx-auto grid w-full max-w-[1800px] flex-1 gap-5 p-4 sm:p-6 lg:min-h-0 lg:grid-cols-12">
        {/* LEFT (5 cols): Auto-Rotating Hero Menu Spotlight */}
        <section className="relative flex flex-col overflow-hidden rounded-3xl border-2 border-[#3A6B4F] bg-gradient-to-b from-[#1E3B2C] to-[#162D21] shadow-2xl lg:col-span-5 lg:min-h-0">
          {/* Smooth Top Slide Progress Bar */}
          <div className="h-1.5 w-full bg-[#13261C]">
            <div
              className="h-full bg-gradient-to-r from-[#FEF5D4] via-[#EE6C4D] to-[#5D9668] transition-all duration-100"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {currentSpotlight ? (
            <div className="flex flex-1 flex-col p-5 lg:min-h-0">
              <div className="flex items-center justify-between gap-2">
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

              {/* Large Appetizing Menu Photo */}
              <div className="relative mt-4 flex-1 min-h-[220px] overflow-hidden rounded-3xl border-4 border-white/15 bg-[#13261C] shadow-xl">
                <img
                  key={currentSpotlight.id}
                  src={currentSpotlight.image_url}
                  alt={currentSpotlight.name}
                  className="h-full w-full object-cover transition duration-700"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#13261C]/90 via-[#13261C]/35 to-transparent" />
                <div className="absolute bottom-4 right-4 rounded-2xl bg-[#EE6C4D] px-5 py-2.5 text-white shadow-xl ring-2 ring-white/40">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#FEF5D4]">
                    Harga
                  </p>
                  <p className="tabular-nums font-display text-2xl font-extrabold leading-none sm:text-3xl">
                    {formatRp(currentSpotlight.price)}
                  </p>
                </div>
              </div>

              {/* Spotlight Menu Details */}
              <div className="mt-4 shrink-0">
                <h2 className="font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl lg:text-4xl">
                  {currentSpotlight.name}
                </h2>
                <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#D2E6D6]">
                  {currentSpotlight.description}
                </p>

                <div className="mt-4 flex items-center justify-between border-t border-[#2F5740] pt-3 text-xs font-bold text-[#B8DABF]">
                  <span>
                    Menu{" "}
                    <strong className="tabular-nums text-white">
                      {spotlightIdx + 1} / {spotlightPool.length}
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
            <div className="flex flex-1 items-center justify-center p-10 text-sm text-[#B8DABF]">
              Memuat katalog menu Pendopo Coffee...
            </div>
          )}
        </section>

        {/* RIGHT (7 cols): Auto-Rotating Category Price Board */}
        <section className="flex flex-col rounded-3xl border-2 border-[#3A6B4F] bg-[#FDFCF6] p-5 text-[#1F3A2B] shadow-2xl lg:col-span-7 lg:min-h-0">
          {/* Category Board Header + Pill Stepper */}
          <div className="shrink-0 border-b-2 border-[#E5F3E7] pb-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#5D9668]">
                  Daftar Menu &amp; Harga Live • Halaman {(catPageIdx % Math.max(1, categories.length)) + 1} dari{" "}
                  {Math.max(1, categories.length)}
                </p>
                <h2 className="font-display mt-0.5 text-2xl font-extrabold text-[#1F3A2B] sm:text-3xl">
                  {currentCategory || "Buku Menu"}
                </h2>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setCatPageIdx(
                      (prev) =>
                        (prev - 1 + Math.max(1, categories.length)) %
                        Math.max(1, categories.length)
                    )
                  }
                  className="rounded-xl border border-[#B8DABF] bg-[#E5F3E7] p-2 text-[#1F3A2B] hover:bg-[#5D9668] hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCatPageIdx((prev) => (prev + 1) % Math.max(1, categories.length))
                  }
                  className="rounded-xl border border-[#B8DABF] bg-[#E5F3E7] p-2 text-[#1F3A2B] hover:bg-[#5D9668] hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Category Indicator Strip */}
            <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
              {categories.map((cat, idx) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatPageIdx(idx)}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold transition ${
                    cat === currentCategory
                      ? "bg-[#5D9668] text-white shadow-xs"
                      : "bg-[#E5F3E7]/80 text-[#5C7265] hover:bg-[#E5F3E7]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* 2-Column Crisp Price List Cards */}
          <div className="mt-4 grid flex-1 content-start gap-3 overflow-y-auto pr-1 sm:grid-cols-2 lg:min-h-0">
            {currentCategoryItems.map((item) => {
              const isHighlighted = currentSpotlight?.id === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    const idx = spotlightPool.findIndex((p) => p.id === item.id);
                    if (idx >= 0) {
                      setSpotlightIdx(idx);
                      setProgressPct(0);
                    }
                  }}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-2.5 transition ${
                    isHighlighted
                      ? "border-[#EE6C4D] bg-[#FEF5D4]/75 shadow-md"
                      : "border-[#DCE7DD] bg-white hover:border-[#5D9668]"
                  } ${!item.is_available ? "opacity-45 grayscale" : ""}`}
                >
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#DCE7DD] bg-[#E5F3E7]">
                    <img
                      src={item.image_url}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                    {!item.is_available && (
                      <span className="absolute inset-0 flex items-center justify-center bg-[#1F3A2B]/80 text-[10px] font-extrabold text-white">
                        HABIS
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-display line-clamp-1 text-sm font-extrabold text-[#1F3A2B] sm:text-base">
                        {item.name}
                      </p>
                      {item.is_best_seller && (
                        <Star className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-[#F59E0B] text-[#F59E0B]" />
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-[#5C7265]">
                      {item.description}
                    </p>
                    <p className="tabular-nums mt-1 text-base font-extrabold text-[#EE6C4D]">
                      {formatRp(item.price)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Bottom Live Ready-Orders + Promo Running Ticker */}
      <footer className="shrink-0 border-t border-[#2F5740] bg-[#0E1E16]">
        {readyOrders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-[#2F5740] bg-[#21402F] px-5 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EE6C4D] px-3 py-1 font-extrabold text-white">
              <Bell className="h-3.5 w-3.5 animate-bounce" />
              PESANAN SIAP DIAMBIL:
            </span>
            <div className="flex flex-wrap gap-2">
              {readyOrders.slice(0, 6).map((ord) => (
                <span
                  key={ord.id}
                  className="rounded-xl border border-[#B8DABF]/40 bg-[#13261C] px-3 py-1 font-extrabold text-[#FEF5D4]"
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
            <div className="animate-marquee whitespace-nowrap text-xs font-bold text-[#E5F3E7]">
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

          <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-[#3A6B4F] bg-[#1B3527] px-3 py-1 text-[11px] font-extrabold text-[#B8DABF] md:inline-flex">
            <QrCode className="h-3.5 w-3.5 text-[#FEF5D4]" />
            Scan QR di Meja • Pesan Tanpa Antre
          </span>
        </div>
      </footer>
    </div>
  );
}
