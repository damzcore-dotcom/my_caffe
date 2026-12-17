import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pendopo Coffee Purwakarta — #TimelessCoffee • Menu Online & Booking Meja",
  description:
    "Pendopo Coffee Purwakarta (Jl. Veteran / Sadang No.15): ruang Joglo terbuka & taman hijau asri. Lihat 100+ menu resmi, booking meja, pesan QR & QRIS.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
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
