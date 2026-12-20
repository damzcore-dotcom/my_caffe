"use client";

import { useEffect, useState } from "react";
import type { EnabledModules } from "@/lib/types";

export const DEFAULT_ENABLED_MODULES: EnabledModules = {
  hr_payroll: true,
  facilities: true,
  recipes_bom: true,
  events: true,
  display_tv: true,
  online_booking: true,
};

export interface CafeBrandIdentity {
  name: string;
  tagline: string;
  logo_url: string;
  modules: EnabledModules;
}

const BRAND_STORAGE_KEY = "mycaffe_brand_identity_v1";

export const DEFAULT_BRAND: CafeBrandIdentity = {
  name: "Pendopo Coffee",
  tagline: "#TimelessCoffee • Purwakarta",
  logo_url: "",
  modules: DEFAULT_ENABLED_MODULES,
};

export function getCachedBrand(): CafeBrandIdentity {
  if (typeof window === "undefined") return DEFAULT_BRAND;
  try {
    const raw = window.localStorage.getItem(BRAND_STORAGE_KEY);
    if (!raw) return DEFAULT_BRAND;
    const parsed = JSON.parse(raw) as Partial<CafeBrandIdentity>;
    return {
      name: parsed.name?.trim() || DEFAULT_BRAND.name,
      tagline: parsed.tagline ?? DEFAULT_BRAND.tagline,
      logo_url: parsed.logo_url?.trim() || "",
      modules: {
        ...DEFAULT_ENABLED_MODULES,
        ...(parsed.modules || {}),
      },
    };
  } catch {
    return DEFAULT_BRAND;
  }
}

export function applyCafeBrand(brand: Partial<CafeBrandIdentity>): CafeBrandIdentity {
  const current = getCachedBrand();
  const next: CafeBrandIdentity = {
    name: brand.name?.trim() || current.name || DEFAULT_BRAND.name,
    tagline:
      typeof brand.tagline === "string"
        ? brand.tagline
        : current.tagline || DEFAULT_BRAND.tagline,
    logo_url:
      typeof brand.logo_url === "string"
        ? brand.logo_url.trim()
        : current.logo_url || "",
    modules: {
      ...DEFAULT_ENABLED_MODULES,
      ...(current.modules || {}),
      ...(brand.modules || {}),
    },
  };

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(
        new CustomEvent<CafeBrandIdentity>("mycaffe:brand-changed", {
          detail: next,
        })
      );
    } catch {
      // ignore
    }

    // Also update browser tab favicon when a custom cafe logo is configured
    if (next.logo_url && typeof document !== "undefined") {
      let icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!icon) {
        icon = document.createElement("link");
        icon.rel = "icon";
        document.head.appendChild(icon);
      }
      icon.href = next.logo_url;
    }
  }

  return next;
}

export function resolveAbsoluteLogoUrl(logoUrl?: string | null): string {
  const clean = (logoUrl || "").trim();
  if (!clean) return "";
  if (/^https?:\/\//i.test(clean) || clean.startsWith("data:")) return clean;
  if (typeof window !== "undefined") {
    return `${window.location.origin}${clean.startsWith("/") ? clean : `/${clean}`}`;
  }
  return clean;
}

export function useCafeBrand(): CafeBrandIdentity {
  const [brand, setBrand] = useState<CafeBrandIdentity>(DEFAULT_BRAND);

  useEffect(() => {
    setBrand(getCachedBrand());
    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<CafeBrandIdentity>;
      if (custom.detail) {
        setBrand(custom.detail);
      } else {
        setBrand(getCachedBrand());
      }
    };
    window.addEventListener("mycaffe:brand-changed", handler);
    return () => window.removeEventListener("mycaffe:brand-changed", handler);
  }, []);

  return brand;
}
