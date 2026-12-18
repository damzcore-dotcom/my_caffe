export type CafeThemeId =
  | "japandi"
  | "dark_roastery"
  | "warm_terracotta"
  | "vibrant_matcha"
  | "heritage_bistro";

export interface CafeThemeOption {
  id: CafeThemeId;
  name: string;
  tagline: string;
  description: string;
  isDark: boolean;
  fontStyle: "serif" | "sans";
  swatches: {
    canvas: string;
    primary: string;
    accent: string;
    card: string;
    text: string;
  };
}

export const CAFE_THEMES: CafeThemeOption[] = [
  {
    id: "japandi",
    name: "Japandi / Nordic Minimalist",
    tagline: "Tenang, Bersih & Editorial",
    description:
      "Kanvas alabaster hangat, tipografi serif elegan, tombol hitam arang minimalis ala kafe spesialis Jepang-Skandinavia.",
    isDark: false,
    fontStyle: "serif",
    swatches: {
      canvas: "#F7F6F2",
      primary: "#2B2825",
      accent: "#1C1917",
      card: "#FFFFFF",
      text: "#1C1917",
    },
  },
  {
    id: "dark_roastery",
    name: "Dark Roastery / Industrial Espresso",
    tagline: "Maskulin, Gelap & Premium",
    description:
      "Latar espresso obsidian pekat dengan aksen tembaga amber hangat dan kontras tinggi ala coffee roastery industrial.",
    isDark: true,
    fontStyle: "sans",
    swatches: {
      canvas: "#13100E",
      primary: "#8E5320",
      accent: "#C96B1C",
      card: "#1D1916",
      text: "#F5EFE6",
    },
  },
  {
    id: "warm_terracotta",
    name: "Warm Terracotta / Cozy Artisan",
    tagline: "Hangat, Nyaman & Bakery Artisan",
    description:
      "Nuansa krem linen hangat berpadu aksen terakota bata lembut dan tipografi serif ramah khas artisan bakery & brunch.",
    isDark: false,
    fontStyle: "serif",
    swatches: {
      canvas: "#FAF3EB",
      primary: "#B85A3D",
      accent: "#C86446",
      card: "#FFFFFF",
      text: "#2D1E17",
    },
  },
  {
    id: "vibrant_matcha",
    name: "Vibrant Matcha & Pastel Pop",
    tagline: "Segar, Modern & Kekinian",
    description:
      "Hijau matcha segar, aksen coral cerah, dan sentuhan warna pastel mint-butter-pink yang ramah keluarga & anak muda.",
    isDark: false,
    fontStyle: "sans",
    swatches: {
      canvas: "#FDFCF6",
      primary: "#5D9668",
      accent: "#EE6C4D",
      card: "#FFFFFF",
      text: "#1F3A2B",
    },
  },
  {
    id: "heritage_bistro",
    name: "Heritage Bistro / Classic European",
    tagline: "Klasik, Mewah & Parisian Bistro",
    description:
      "Marun burgundy bangsawan, aksen emas antik, latar perkamen gading hangat, dan tipografi serif klasik ala bistro Eropa.",
    isDark: false,
    fontStyle: "serif",
    swatches: {
      canvas: "#F8F4EC",
      primary: "#541822",
      accent: "#9E7B34",
      card: "#FFFDF9",
      text: "#2C1116",
    },
  },
];

const THEME_STORAGE_KEY = "mycaffe_active_theme_v1";

export function applyCafeTheme(themeId: string | undefined | null): CafeThemeId {
  const valid: CafeThemeId[] = [
    "japandi",
    "dark_roastery",
    "warm_terracotta",
    "vibrant_matcha",
    "heritage_bistro",
  ];
  const resolved: CafeThemeId =
    themeId && valid.includes(themeId as CafeThemeId)
      ? (themeId as CafeThemeId)
      : "vibrant_matcha";

  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", resolved);
    const metaTheme = CAFE_THEMES.find((t) => t.id === resolved);
    if (metaTheme) {
      let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "theme-color";
        document.head.appendChild(meta);
      }
      meta.content = metaTheme.isDark ? metaTheme.swatches.canvas : metaTheme.swatches.primary;
    }
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, resolved);
    } catch {
      // ignore
    }
  }
  return resolved;
}

export function getCachedCafeTheme(): CafeThemeId {
  if (typeof window === "undefined") return "vibrant_matcha";
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (
      raw === "japandi" ||
      raw === "dark_roastery" ||
      raw === "warm_terracotta" ||
      raw === "vibrant_matcha" ||
      raw === "heritage_bistro"
    ) {
      return raw;
    }
  } catch {
    // ignore
  }
  return "vibrant_matcha";
}
