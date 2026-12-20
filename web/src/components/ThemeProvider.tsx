"use client";

import { useEffect } from "react";
import { apiFetch, BRANCH_KEMANG_ID, DEFAULT_CAFE_SLUG, getWsBase } from "@/lib/api";
import { applyCafeTheme, getCachedCafeTheme } from "@/lib/themes";
import type { Tenant } from "@/lib/types";

export function ThemeProvider() {
  useEffect(() => {
    // 1. Apply cached theme immediately to avoid any flash
    applyCafeTheme(getCachedCafeTheme());

    const syncTheme = async () => {
      try {
        const res = await apiFetch<{ tenant?: Tenant }>(
          `/public/${DEFAULT_CAFE_SLUG}/branches`
        );
        if (res.tenant?.theme_id) {
          applyCafeTheme(res.tenant.theme_id);
        }
      } catch {
        // keep cached theme
      }
    };

    syncTheme();

    // 2. Listen for instant theme changes triggered from Admin Settings in same browser
    const onThemeEvent = (ev: Event) => {
      const custom = ev as CustomEvent<string>;
      if (custom.detail) {
        applyCafeTheme(custom.detail);
      }
    };
    window.addEventListener("mycaffe:theme-changed", onThemeEvent);

    // 3. Real-time sync across TV Display, POS, KDS & open customer tabs via WebSocket
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${getWsBase()}/ws/branches/${BRANCH_KEMANG_ID}`);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg?.event === "catalog_updated" && msg?.data?.kind === "appearance") {
            syncTheme();
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }

    return () => {
      window.removeEventListener("mycaffe:theme-changed", onThemeEvent);
      ws?.close();
    };
  }, []);

  return null;
}
