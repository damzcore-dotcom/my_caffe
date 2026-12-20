"use client";

import { Coffee } from "lucide-react";

interface CafeBrandLogoProps {
  logoUrl?: string | null;
  cafeName?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  shape?: "rounded" | "circle";
  variant?: "light" | "dark" | "matcha";
  className?: string;
}

const SIZE_MAP = {
  xs: { box: "h-8 w-8 p-1", icon: "h-4 w-4" },
  sm: { box: "h-9 w-9 p-1", icon: "h-5 w-5" },
  md: { box: "h-10 w-10 p-1.5", icon: "h-5 w-5" },
  lg: { box: "h-12 w-12 p-1.5", icon: "h-6 w-6" },
  xl: { box: "h-16 w-16 p-2", icon: "h-8 w-8" },
};

/**
 * Pixel-precise Cafe Logo container used consistently across Landing Page, Admin Sidebar,
 * POS, KDS, Display TV, Login, Setup, and Employee Portal.
 * Uses `object-contain` inside a locked `aspect-square` crisp frame so ANY logo aspect ratio
 * (round, square, wide, transparent PNG) stays crisp, centered, uncropped, and never stretched!
 */
export function CafeBrandLogo({
  logoUrl,
  cafeName = "Logo Kafe",
  size = "md",
  shape = "rounded",
  variant = "light",
  className = "",
}: CafeBrandLogoProps) {
  const { box, icon } = SIZE_MAP[size];
  const radius = shape === "circle" ? "rounded-full" : "rounded-2xl";
  const cleanUrl = (logoUrl || "").trim();

  if (cleanUrl) {
    return (
      <span
        data-brand-logo="true"
        className={`relative inline-flex aspect-square shrink-0 items-center justify-center overflow-hidden border border-[#DCE7DD] shadow-xs ${box} ${radius} ${className}`}
        style={{ backgroundColor: "#FFFFFF" }}
      >
        <img
          src={cleanUrl}
          alt={cafeName}
          className="h-full w-full object-contain object-center"
        />
      </span>
    );
  }

  const fallbackBg =
    variant === "matcha"
      ? "bg-[#5D9668] text-white"
      : variant === "dark"
      ? "bg-white/15 text-white border border-white/20"
      : "bg-white text-[#477A52] border border-[#DCE7DD]";

  return (
    <span
      className={`inline-flex aspect-square shrink-0 items-center justify-center shadow-xs ${box} ${radius} ${fallbackBg} ${className}`}
    >
      <Coffee className={icon} />
    </span>
  );
}
