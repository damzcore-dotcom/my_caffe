import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "CMS (Caffe Management System) — Pendopo Coffee Purwakarta",
  description:
    "CMS (Caffe Management System) terpadu: Menu Online, Booking Meja, Fasilitas Karaoke, POS Kasir, Dapur KDS, Display TV, Laporan Keuangan P&L, dan HR/Absensi GPS & Slip Gaji.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#5D9668",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" data-theme="vibrant_matcha" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#FDFCF6] text-[#1F3A2B] antialiased transition-colors duration-300">
        <ThemeProvider />
        {children}
      </body>
    </html>
  );
}
