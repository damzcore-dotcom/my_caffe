import React from "react";
import {
  AbsoluteFill,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export const FPS = 30;

const CHAPTERS = [
  { id: "intro", label: "01. Pengenalan & Jalankan", duration: 240 },      // 8s
  { id: "login", label: "02. Login & 6 Peran User", duration: 360 },       // 12s
  { id: "settings", label: "03. Pengaturan 5 Tab", duration: 360 },        // 12s
  { id: "catalog", label: "04. Menu, Resep & Meja", duration: 360 },       // 12s
  { id: "guest", label: "05. Reservasi & Peta Meja", duration: 390 },      // 13s
  { id: "pos", label: "06. POS, KDS & Display TV", duration: 420 },        // 14s
  { id: "hr", label: "07. Absensi GPS & Slip Gaji", duration: 390 },       // 13s
  { id: "finance", label: "08. Laporan Keuangan P&L", duration: 360 },     // 12s
] as const;

export const TOTAL_DURATION_FRAMES = CHAPTERS.reduce(
  (acc, c) => acc + c.duration,
  0
);

const PALETTE = {
  bg: "#FDFCF6",
  deep: "#1F3A2B",
  primary: "#5D9668",
  primaryDark: "#477A52",
  accent: "#EE6C4D",
  mint: "#E5F3E7",
  butter: "#FEF5D4",
  sky: "#E3F0FB",
  pink: "#FCE4E4",
  border: "#DCE7DD",
  muted: "#5C7265",
  white: "#FFFFFF",
};

const FONT =
  '"Segoe UI", -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", Arial, sans-serif';

const SceneFrame: React.FC<{
  chapterIndex: number;
  tag: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}> = ({ chapterIndex, tag, title, subtitle, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerEnter = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 120 },
  });
  const headerY = interpolate(headerEnter, [0, 1], [24, 0]);
  const headerOpacity = interpolate(frame, [0, 14], [0, 1], {
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: PALETTE.bg,
        fontFamily: FONT,
        color: PALETTE.deep,
        padding: "46px 68px 88px 68px",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Top Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 28,
          opacity: headerOpacity,
          transform: `translateY(${headerY}px)`,
        }}
      >
        <div>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              backgroundColor: PALETTE.mint,
              border: `1px solid #B8DABF`,
              color: PALETTE.primaryDark,
              padding: "6px 16px",
              borderRadius: 999,
              fontSize: 18,
              fontWeight: 800,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            <span>{tag}</span>
          </div>
          <h1
            style={{
              margin: "12px 0 6px 0",
              fontSize: 46,
              fontWeight: 800,
              letterSpacing: "-0.02em",
              lineHeight: 1.12,
              color: PALETTE.deep,
            }}
          >
            {title}
          </h1>
          <p style={{ margin: 0, fontSize: 22, color: PALETTE.muted }}>
            {subtitle}
          </p>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            backgroundColor: PALETTE.white,
            border: `1.5px solid ${PALETTE.border}`,
            borderRadius: 16,
            padding: "12px 20px",
          }}
        >
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              backgroundColor: PALETTE.primary,
              color: PALETTE.white,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 900,
              fontSize: 20,
            }}
          >
            PC
          </div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>Pendopo Coffee</div>
            <div style={{ fontSize: 14, color: PALETTE.muted }}>
              CMS • Caffe Management System
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        {children}
      </div>

      {/* Bottom Chapter Progress Bar */}
      <div
        style={{
          position: "absolute",
          left: 68,
          right: 68,
          bottom: 24,
          display: "flex",
          gap: 8,
          alignItems: "center",
        }}
      >
        {CHAPTERS.map((ch, idx) => {
          const isCurrent = idx === chapterIndex;
          const isDone = idx < chapterIndex;
          return (
            <div
              key={ch.id}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 5,
              }}
            >
              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  backgroundColor: isDone
                    ? PALETTE.primary
                    : isCurrent
                    ? PALETTE.accent
                    : PALETTE.border,
                }}
              />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: isCurrent ? 800 : 600,
                  color: isCurrent ? PALETTE.deep : PALETTE.muted,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {ch.label}
              </span>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const Card: React.FC<{
  children: React.ReactNode;
  delay?: number;
  style?: React.CSSProperties;
}> = ({ children, delay = 0, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({
    frame: Math.max(0, frame - delay),
    fps,
    config: { damping: 16, stiffness: 120 },
  });
  const y = interpolate(s, [0, 1], [28, 0]);
  const opacity = interpolate(frame, [delay, delay + 12], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        backgroundColor: PALETTE.white,
        border: `1.5px solid ${PALETTE.border}`,
        borderRadius: 22,
        padding: 26,
        boxShadow: "0 8px 24px rgba(31,58,43,0.06)",
        opacity,
        transform: `translateY(${y}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/* ============================================================================
   SCENE 1: INTRO & 1-CLICK STARTUP
   ============================================================================ */
const SceneIntro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 14, stiffness: 100 } });
  const scale = interpolate(pop, [0, 1], [0.94, 1]);

  return (
    <AbsoluteFill
      style={{
        background:
          "linear-gradient(145deg, #1F3A2B 0%, #2B523C 55%, #477A52 100%)",
        fontFamily: FONT,
        color: PALETTE.white,
        padding: "70px 90px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ transform: `scale(${scale})`, transformOrigin: "left top" }}>
        <div
          style={{
            display: "inline-block",
            padding: "10px 22px",
            borderRadius: 999,
            backgroundColor: "rgba(254,245,212,0.16)",
            border: "1px solid rgba(254,245,212,0.4)",
            color: PALETTE.butter,
            fontSize: 20,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          Video Tutorial Resmi • Panduan Semua Peran User
        </div>
        <h1
          style={{
            fontSize: 78,
            fontWeight: 900,
            lineHeight: 1.08,
            margin: "26px 0 18px 0",
            letterSpacing: "-0.025em",
          }}
        >
          CMS — Caffe Management System
        </h1>
        <p
          style={{
            fontSize: 28,
            lineHeight: 1.45,
            color: PALETTE.mint,
            maxWidth: 1320,
            margin: 0,
          }}
        >
          Panduan lengkap penggunaan sistem kafe terpadu: Login, Pengaturan 5 Tema &amp; Modul, Menu/Resep HPP, Reservasi + Peta Lokasi Meja, POS Kasir, Dapur KDS, Display TV, Absensi GPS/Wajah &amp; Slip Gaji, hingga Laporan Laba Rugi (P&amp;L).
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 24,
        }}
      >
        {[
          {
            badge: "Langkah Awal",
            title: "jalankan-mycaffe.bat",
            desc: "Klik 2× untuk menyalakan Backend (8080) & Web (3000) otomatis tanpa terminal.",
          },
          {
            badge: "Akses Multi-Device",
            title: "Wi-Fi / LAN Otomatis",
            desc: "Buka IP Wi-Fi PC Server (mis. 192.168.100.225:3000) dari Tablet Kasir, TV & HP.",
          },
          {
            badge: "6 Peran Terpadu",
            title: "Owner → Karyawan",
            desc: "Setiap user otomatis masuk ke ruang kerja masing-masing dengan hak akses aman.",
          },
        ].map((item, i) => {
          const op = interpolate(frame, [24 + i * 14, 42 + i * 14], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          return (
            <div
              key={item.title}
              style={{
                backgroundColor: "rgba(255,255,255,0.1)",
                border: "1px solid rgba(255,255,255,0.22)",
                borderRadius: 22,
                padding: 28,
                opacity: op,
              }}
            >
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  color: PALETTE.butter,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                }}
              >
                {item.badge}
              </div>
              <div
                style={{
                  fontSize: 28,
                  fontWeight: 800,
                  margin: "10px 0 8px 0",
                }}
              >
                {item.title}
              </div>
              <div style={{ fontSize: 19, color: PALETTE.mint, lineHeight: 1.4 }}>
                {item.desc}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/* ============================================================================
   SCENE 2: LOGIN, /setup & 6 USER ROLES
   ============================================================================ */
const SceneLoginRoles: React.FC = () => {
  const frame = useCurrentFrame();
  const roles = [
    { role: "Owner", cred: "owner@kopibotani.id • PIN 9999", route: "/dashboard", desc: "Kontrol penuh cabang, tema, payment, laporan & user" },
    { role: "Manajer Cabang", cred: "manager@kopibotani.id • PIN 1111", route: "/dashboard", desc: "Menu, stok, otorisasi void/force-close, HR & P&L" },
    { role: "Kasir (POS)", cred: "kasir@kopibotani.id • PIN 1234", route: "/pos", desc: "Pilih meja, Open Bill, QRIS/Tunai, struk & tutup shift" },
    { role: "Dapur / Barista", cred: "dapur@kopibotani.id • PIN 5678", route: "/kds", desc: "Antrean masak real-time, panduan resep & Stok 86" },
    { role: "Display TV", cred: "display@kopibotani.id", route: "/display", desc: "Layar TV katalog harga berjalan & video produk" },
    { role: "Karyawan (HR)", cred: "Kode EMP-003 • PIN 2222", route: "/attendance", desc: "Absensi GPS + Wajah di HP & Unduh Slip Gaji PDF" },
  ];

  return (
    <SceneFrame
      chapterIndex={1}
      tag="Bab 02 • Autentikasi & Hak Akses"
      title="Login Staf, Setup Kafe Baru & 6 Peran User"
      subtitle="Buka /login untuk masuk via Email/Sandi atau PIN Cepat 4-6 digit. Gunakan /setup saat instalasi kafe baru."
    >
      <div style={{ display: "grid", gridTemplateColumns: "5fr 7fr", gap: 28, flex: 1 }}>
        {/* Left: Login Mockup */}
        <Card delay={6} style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 14 }}>
              Halaman Login (/login)
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 18 }}>
              <div style={{ backgroundColor: PALETTE.primary, color: "#fff", textAlign: "center", padding: "12px", borderRadius: 12, fontWeight: 700, fontSize: 17 }}>
                Email &amp; Sandi
              </div>
              <div style={{ backgroundColor: PALETTE.mint, color: PALETTE.deep, textAlign: "center", padding: "12px", borderRadius: 12, fontWeight: 700, fontSize: 17 }}>
                PIN Cepat Staf
              </div>
            </div>

            <div style={{ backgroundColor: PALETTE.bg, border: `1px solid ${PALETTE.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 12 }}>
              <div style={{ fontSize: 13, color: PALETTE.muted }}>Email Staf</div>
              <div style={{ fontSize: 19, fontWeight: 700, marginTop: 4 }}>owner@kopibotani.id</div>
            </div>
            <div style={{ backgroundColor: PALETTE.bg, border: `1px solid ${PALETTE.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 18 }}>
              <div style={{ fontSize: 13, color: PALETTE.muted }}>Kata Sandi (Salted Hash + Anti Brute-Force)</div>
              <div style={{ fontSize: 19, fontWeight: 700, marginTop: 4 }}>•••••••••••</div>
            </div>
            <div style={{ backgroundColor: PALETTE.accent, color: "#fff", textAlign: "center", padding: "16px", borderRadius: 14, fontWeight: 800, fontSize: 20 }}>
              Masuk Sesuai Peran Otomatis →
            </div>
          </div>

          <div style={{ backgroundColor: PALETTE.butter, border: "1px solid #F5DF98", borderRadius: 14, padding: 16, fontSize: 16 }}>
            <strong>Kafe Baru (/setup):</strong> Jalankan dengan <code>FRESH_INSTALL=true</code> untuk membuat Owner pertama via One-Time Setup Token (Zero Default Password).
          </div>
        </Card>

        {/* Right: 6 Role Matrix */}
        <Card delay={14} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>
            Pemetaan Otomatis 6 Peran Pengguna (/dashboard/users)
          </div>
          {roles.map((r, i) => {
            const op = interpolate(frame, [20 + i * 12, 34 + i * 12], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            return (
              <div
                key={r.role}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  backgroundColor: PALETTE.bg,
                  border: `1px solid ${PALETTE.border}`,
                  borderRadius: 14,
                  padding: "13px 18px",
                  opacity: op,
                }}
              >
                <div>
                  <div style={{ fontSize: 19, fontWeight: 800, color: PALETTE.deep }}>
                    {r.role}{" "}
                    <span style={{ fontSize: 14, fontWeight: 600, color: PALETTE.primaryDark, marginLeft: 8 }}>
                      {r.cred}
                    </span>
                  </div>
                  <div style={{ fontSize: 15, color: PALETTE.muted, marginTop: 3 }}>{r.desc}</div>
                </div>
                <div style={{ backgroundColor: PALETTE.mint, color: PALETTE.primaryDark, padding: "6px 14px", borderRadius: 10, fontFamily: "Consolas, monospace", fontWeight: 800, fontSize: 15 }}>
                  {r.route}
                </div>
              </div>
            );
          })}
        </Card>
      </div>
    </SceneFrame>
  );
};

/* ============================================================================
   SCENE 3: PENGATURAN SISTEM 5 TAB
   ============================================================================ */
const SceneSettings: React.FC = () => {
  const frame = useCurrentFrame();
  const activeTabIdx = Math.min(4, Math.floor(frame / 68));
  const tabs = [
    "1. Identitas & Tema",
    "2. Modul & Cabang",
    "3. Payment & Pajak",
    "4. Promo & Display TV",
    "5. Keamanan",
  ];
  const themes = [
    { name: "Japandi", bg: "#F7F6F2", accent: "#1C1917" },
    { name: "Dark Roastery", bg: "#13100E", accent: "#C96B1C", dark: true },
    { name: "Terracotta", bg: "#FAF3EB", accent: "#B85A3D" },
    { name: "Vibrant Matcha", bg: "#FDFCF6", accent: "#5D9668" },
    { name: "Heritage Bistro", bg: "#F8F4EC", accent: "#541822" },
  ];

  return (
    <SceneFrame
      chapterIndex={2}
      tag="Bab 03 • Konfigurasi Owner"
      title="Pengaturan Sistem Lengkap (/dashboard/settings)"
      subtitle="Seluruh identitas brand, 5 tema global, saklar modul Starter/Full CMS, QRIS, PBJT & keamanan tersusun dalam 5 tab rapi."
    >
      {/* Animated 5-Tab Bar */}
      <div style={{ display: "flex", gap: 12, marginBottom: 22 }}>
        {tabs.map((t, idx) => (
          <div
            key={t}
            style={{
              flex: 1,
              textAlign: "center",
              padding: "14px 12px",
              borderRadius: 14,
              fontSize: 18,
              fontWeight: 800,
              backgroundColor: idx === activeTabIdx ? PALETTE.primary : PALETTE.white,
              color: idx === activeTabIdx ? "#fff" : PALETTE.muted,
              border: `1.5px solid ${idx === activeTabIdx ? PALETTE.primary : PALETTE.border}`,
            }}
          >
            {t}
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, flex: 1 }}>
        <Card delay={8}>
          <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 14 }}>
            Logo Presisi &amp; 5 Tema Global Seragam
          </div>
          <p style={{ fontSize: 17, color: PALETTE.muted, marginTop: 0 }}>
            Upload 1 logo PNG/JPG — otomatis presisi di Website, Sidebar, POS, KDS, Display TV, Struk, Slip Gaji &amp; Laporan PDF.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 10, marginTop: 18 }}>
            {themes.map((th) => (
              <div
                key={th.name}
                style={{
                  backgroundColor: th.bg,
                  color: th.dark ? "#F5EFE6" : "#1F3A2B",
                  border: `2px solid ${th.accent}`,
                  borderRadius: 14,
                  padding: "14px 10px",
                  textAlign: "center",
                }}
              >
                <div style={{ width: 26, height: 26, borderRadius: 99, backgroundColor: th.accent, margin: "0 auto 8px auto" }} />
                <div style={{ fontSize: 13, fontWeight: 800 }}>{th.name}</div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 22, backgroundColor: PALETTE.bg, border: `1px solid ${PALETTE.border}`, borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 6 }}>
              Manajemen Modul CMS &amp; Mode Cabang
            </div>
            <div style={{ fontSize: 16, color: PALETTE.muted, lineHeight: 1.45 }}>
              • <strong>Mode Starter (Ringan)</strong> vs <strong>Mode Full CMS</strong> (1 klik)<br />
              • <strong>1 Cabang Tunggal</strong> vs <strong>Multi-Cabang</strong> otomatis mengatur dropdown website
            </div>
          </div>
        </Card>

        <Card delay={16}>
          <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 14 }}>
            Payment Gateway QRIS, PBJT &amp; Keamanan Lokal
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ backgroundColor: PALETTE.mint, borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 18, fontWeight: 800 }}>QRIS Dinamis (Midtrans / Xendit / DOKU)</div>
              <div style={{ fontSize: 15, color: PALETTE.deep, marginTop: 4 }}>
                Webhook HMAC-SHA256 terverifikasi • Aturan MDR BI Usaha Mikro bebas MDR ≤ Rp500rb.
              </div>
            </div>
            <div style={{ backgroundColor: PALETTE.butter, borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 18, fontWeight: 800 }}>PBJT &amp; Service Charge Fleksibel</div>
              <div style={{ fontSize: 15, color: PALETTE.deep, marginTop: 4 }}>
                Pilih <strong>Ditanggung Pembeli</strong> atau <strong>Ditanggung Kafe/Owner</strong> (Harga Nett Rp0 tambahan) per cabang.
              </div>
            </div>
            <div style={{ backgroundColor: PALETTE.sky, borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 18, fontWeight: 800 }}>Display TV Video &amp; Kunci Jaringan Lokal</div>
              <div style={{ fontSize: 15, color: PALETTE.deep, marginTop: 4 }}>
                Atur interval slide, upload video produk <code>.mp4</code>, serta kunci POS/KDS khusus Wi-Fi kafe atau perangkat terdaftar.
              </div>
            </div>
          </div>
        </Card>
      </div>
    </SceneFrame>
  );
};

/* ============================================================================
   SCENE 4: MENU, RESEP BOM & HPP, STOK, DENAH MEJA & PAIRING PERANGKAT
   ============================================================================ */
const SceneCatalog: React.FC = () => {
  return (
    <SceneFrame
      chapterIndex={3}
      tag="Bab 04 & 05 • Katalog, Gudang & Denah"
      title="Menu, Resep Otomatis (BOM), Denah Meja & Kunci Perangkat"
      subtitle="Setiap transaksi otomatis memotong stok bahan baku sesuai resep dan menghitung HPP serta margin laba secara real-time."
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 22, flex: 1 }}>
        <Card delay={6}>
          <div style={{ fontSize: 15, fontWeight: 800, color: PALETTE.primaryDark, textTransform: "uppercase" }}>
            /dashboard/recipes &amp; /inventory
          </div>
          <div style={{ fontSize: 25, fontWeight: 800, margin: "8px 0 12px 0" }}>
            Resep BOM &amp; Potong Stok Otomatis
          </div>
          <div style={{ backgroundColor: PALETTE.bg, borderRadius: 14, padding: 16, border: `1px solid ${PALETTE.border}`, marginBottom: 14 }}>
            <div style={{ fontSize: 18, fontWeight: 800 }}>Kopi Susu Warga • Rp25.000</div>
            <div style={{ fontSize: 15, color: PALETTE.muted, marginTop: 6 }}>
              • Biji Arabika Gayo: <strong>18 gram</strong><br />
              • Fresh Milk Barista: <strong>140 ml</strong><br />
              • Gula Aren Cair: <strong>25 ml</strong>
            </div>
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${PALETTE.border}`, display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: 16 }}>
              <span>HPP: Rp8.200</span>
              <span style={{ color: PALETTE.primaryDark }}>Margin 67%</span>
            </div>
          </div>
          <p style={{ fontSize: 16, color: PALETTE.muted, margin: 0 }}>
            Jika stok bahan habis (0), menu otomatis ditandai <strong>HABIS (86)</strong> di POS &amp; Website. Void sebelum dimasak mengembalikan bahan otomatis.
          </p>
        </Card>

        <Card delay={16}>
          <div style={{ fontSize: 15, fontWeight: 800, color: PALETTE.primaryDark, textTransform: "uppercase" }}>
            /dashboard/tables &amp; /facilities
          </div>
          <div style={{ fontSize: 25, fontWeight: 800, margin: "8px 0 12px 0" }}>
            Layout Meja &amp; Fasilitas Karaoke
          </div>
          <div style={{ backgroundColor: PALETTE.mint, borderRadius: 14, padding: 16, border: "1.5px dashed #5D9668", marginBottom: 14 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div style={{ backgroundColor: "#fff", borderRadius: 10, padding: 10, textAlign: "center", fontWeight: 800, fontSize: 15 }}>Pintu Masuk</div>
              <div style={{ backgroundColor: "#fff", borderRadius: 10, padding: 10, textAlign: "center", fontWeight: 800, fontSize: 15 }}>Coffee Bar</div>
              <div style={{ backgroundColor: PALETTE.butter, borderRadius: 10, padding: 10, textAlign: "center", fontWeight: 800, fontSize: 15 }}>Joglo 03 (4p)</div>
              <div style={{ backgroundColor: PALETTE.sky, borderRadius: 10, padding: 10, textAlign: "center", fontWeight: 800, fontSize: 15 }}>Gazebo A (8p)</div>
            </div>
          </div>
          <p style={{ fontSize: 16, color: PALETTE.muted, margin: 0 }}>
            Seret meja &amp; zona ruangan (Bar, Taman, Panggung). Tambahkan pula paket <strong>Karaoke / VIP Room</strong> di <code>/dashboard/facilities</code> yang langsung sinkron ke POS &amp; Landing Page.
          </p>
        </Card>

        <Card delay={26}>
          <div style={{ fontSize: 15, fontWeight: 800, color: PALETTE.primaryDark, textTransform: "uppercase" }}>
            /dashboard/devices &amp; /receipt
          </div>
          <div style={{ fontSize: 25, fontWeight: 800, margin: "8px 0 12px 0" }}>
            Pairing Perangkat &amp; Struk 58/80mm
          </div>
          <div style={{ backgroundColor: PALETTE.bg, borderRadius: 14, padding: 16, border: `1px solid ${PALETTE.border}`, marginBottom: 14 }}>
            <div style={{ fontSize: 14, color: PALETTE.muted }}>Kode Aktivasi 1× Pakai (15 Menit)</div>
            <div style={{ fontFamily: "Consolas, monospace", fontSize: 26, fontWeight: 900, letterSpacing: "0.08em", margin: "6px 0" }}>
              PAIR-8429-PWK
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <span style={{ backgroundColor: "#25D366", color: "#fff", padding: "6px 12px", borderRadius: 8, fontWeight: 800, fontSize: 14 }}>WhatsApp</span>
              <span style={{ backgroundColor: "#229ED9", color: "#fff", padding: "6px 12px", borderRadius: 8, fontWeight: 800, fontSize: 14 }}>Telegram</span>
              <span style={{ backgroundColor: PALETTE.mint, color: PALETTE.deep, padding: "6px 12px", borderRadius: 8, fontWeight: 800, fontSize: 14 }}>Salin Link</span>
            </div>
          </div>
          <p style={{ fontSize: 16, color: PALETTE.muted, margin: 0 }}>
            Aman untuk hosting publik + IP dinamis. Di <code>/dashboard/receipt</code>, atur cetak langsung otomatis ke printer kasir tanpa dialog preview.
          </p>
        </Card>
      </div>
    </SceneFrame>
  );
};

/* ============================================================================
   SCENE 5: PELANGGAN — LANDING HP, RESERVASI + PETA LOKASI MEJA & QR ORDER
   ============================================================================ */
const SceneGuestFlow: React.FC = () => {
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame * 0.25) * 0.06;

  return (
    <SceneFrame
      chapterIndex={4}
      tag="Bab 06 • Pengalaman Pelanggan"
      title="Reservasi Online, Peta Lokasi Meja Saat Tiba & QR Order"
      subtitle="Calon pembeli bisa melihat suasana kafe di HP, booking meja + pre-order, dan langsung menemukan posisi mejanya di peta."
    >
      <div style={{ display: "grid", gridTemplateColumns: "6.5fr 5.5fr", gap: 28, flex: 1 }}>
        {/* Interactive Guest Table Map Mockup */}
        <Card delay={6} style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <div>
              <span style={{ backgroundColor: PALETTE.butter, color: "#92400E", padding: "4px 12px", borderRadius: 99, fontFamily: "Consolas, monospace", fontWeight: 800, fontSize: 15 }}>
                BK-PWK-2041
              </span>
              <div style={{ fontSize: 26, fontWeight: 800, marginTop: 6 }}>
                Peta Lokasi Meja Anda: Joglo 03 (M03)
              </div>
            </div>
            <div style={{ backgroundColor: PALETTE.mint, color: PALETTE.primaryDark, padding: "8px 14px", borderRadius: 12, fontWeight: 800, fontSize: 15 }}>
              /booking?code=BK-PWK-2041
            </div>
          </div>

          <div
            style={{
              flex: 1,
              position: "relative",
              backgroundColor: PALETTE.bg,
              border: "2px dashed #8FC299",
              borderRadius: 18,
              padding: 24,
            }}
          >
            {/* Entrance Landmark */}
            <div style={{ position: "absolute", left: 26, bottom: 24, backgroundColor: PALETTE.mint, border: "2px solid #5D9668", borderRadius: 12, padding: "10px 18px", fontWeight: 800, fontSize: 16 }}>
              Pintu Masuk Utama
            </div>
            {/* Coffee Bar */}
            <div style={{ position: "absolute", left: 26, top: 24, backgroundColor: PALETTE.butter, border: "2px solid #D97706", borderRadius: 12, padding: "10px 22px", fontWeight: 800, fontSize: 16 }}>
              Coffee Bar &amp; Kasir
            </div>
            {/* Other Dimmed Tables */}
            <div style={{ position: "absolute", left: 320, top: 44, opacity: 0.45, backgroundColor: "#fff", border: `2px solid ${PALETTE.border}`, borderRadius: 14, padding: "16px 24px", fontWeight: 700, fontSize: 15 }}>
              M01 • Joglo 01
            </div>
            <div style={{ position: "absolute", right: 34, bottom: 36, opacity: 0.45, backgroundColor: "#fff", border: `2px solid ${PALETTE.border}`, borderRadius: 14, padding: "16px 24px", fontWeight: 700, fontSize: 15 }}>
              M04 • Taman 04
            </div>

            {/* Highlighted Guest Reserved Table with Pulsing Beacon */}
            <div
              style={{
                position: "absolute",
                left: 360,
                top: 175,
                transform: `scale(${pulse})`,
                backgroundColor: PALETTE.butter,
                border: `4px solid ${PALETTE.accent}`,
                borderRadius: 20,
                padding: "22px 32px",
                textAlign: "center",
                boxShadow: "0 14px 36px rgba(238,108,77,0.35)",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: -18,
                  left: "50%",
                  transform: "translateX(-50%)",
                  backgroundColor: PALETTE.accent,
                  color: "#fff",
                  padding: "4px 16px",
                  borderRadius: 99,
                  fontSize: 14,
                  fontWeight: 900,
                  whiteSpace: "nowrap",
                }}
              >
                MEJA ANDA
              </div>
              <div style={{ fontSize: 14, fontWeight: 800, color: PALETTE.muted }}>M03</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: PALETTE.deep }}>Joglo 03</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.primaryDark }}>4 Tamu • Zona Joglo Utama</div>
            </div>
          </div>
        </Card>

        {/* Right: Mobile Landing + QR Order */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <Card delay={14}>
            <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>
              1. Visual Mobile-First Landing Page (/)
            </div>
            <p style={{ fontSize: 17, color: PALETTE.muted, margin: 0, lineHeight: 1.5 }}>
              Pengunjung HP langsung melihat <strong>Strip Foto Suasana Kafe</strong> yang bisa diperbesar layar penuh (Lightbox), katalog menu real-time, fasilitas Karaoke, dan Dock Navigasi Bawah 1-jempol.
            </p>
          </Card>

          <Card delay={24}>
            <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>
              2. Scan QR di Meja (/m/[cabang]/[meja])
            </div>
            <p style={{ fontSize: 17, color: PALETTE.muted, margin: 0, lineHeight: 1.5 }}>
              Pelanggan memilih <strong>Makan di Sini</strong> (wajib masukkan PIN 4 digit dari kasir/struk agar kebal order palsu) atau <strong>Take Away</strong>, mengisi catatan tiap menu, dan memantau progres masak secara live.
            </p>
          </Card>

          <Card delay={34} style={{ backgroundColor: PALETTE.mint, borderColor: "#B8DABF" }}>
            <div style={{ fontSize: 20, fontWeight: 800, color: PALETTE.deep }}>
              Keamanan Transaksi Web &amp; QR Terjamin
            </div>
            <div style={{ fontSize: 16, color: PALETTE.deep, marginTop: 6 }}>
              • Harga, promo &amp; pajak dihitung 100% di server Rust<br />
              • PIN sesi tidak pernah bocor ke publik &amp; dilindungi rate-limit
            </div>
          </Card>
        </div>
      </div>
    </SceneFrame>
  );
};

/* ============================================================================
   SCENE 6: OPERASIONAL HARIAN — POS, KDS & DISPLAY TV
   ============================================================================ */
const ScenePosKdsDisplay: React.FC = () => {
  return (
    <SceneFrame
      chapterIndex={5}
      tag="Bab 07 • Operasional Live"
      title="Alur Harian: Kasir (POS), Dapur (KDS) & Display Menu TV"
      subtitle="Seluruh transaksi kasir dan QR meja terhubung real-time via WebSocket tanpa refresh ke layar Dapur dan TV."
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 22, flex: 1 }}>
        <Card delay={6}>
          <div style={{ display: "inline-block", backgroundColor: PALETTE.accent, color: "#fff", padding: "5px 14px", borderRadius: 99, fontWeight: 800, fontSize: 14 }}>
            /pos — Layar Kasir
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, margin: "12px 0" }}>
            Kasir PC, Tablet &amp; HP
          </div>
          <ol style={{ fontSize: 17, color: PALETTE.deep, lineHeight: 1.65, paddingLeft: 22, margin: 0 }}>
            <li><strong>Wajib pilih meja dulu</strong> (Mode Peta / Grid) agar tak pernah salah meja.</li>
            <li>Tambah menu + catatan khusus tiap item.</li>
            <li><strong>Bayar Langsung</strong> (Tunai/QRIS) atau <strong>Open Bill</strong> (tambah order &amp; lunasi gabungan).</li>
            <li>Kredit <strong>DP Reservasi</strong> otomatis memotong sisa tagihan.</li>
            <li>Cetak struk <strong>58/80mm otomatis</strong> ke printer default.</li>
            <li>Pilih status meja (<em>Perlu Bersih / Kosong / Duduk</em>). Force Close belum lunas wajib <strong>PIN Manajer</strong>.</li>
          </ol>
        </Card>

        <Card delay={16} style={{ backgroundColor: PALETTE.deep, color: "#fff", borderColor: "#2F5740" }}>
          <div style={{ display: "inline-block", backgroundColor: PALETTE.butter, color: PALETTE.deep, padding: "5px 14px", borderRadius: 99, fontWeight: 800, fontSize: 14 }}>
            /kds — Layar Dapur &amp; Bar
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, margin: "12px 0" }}>
            Antrean Real-Time Fullscreen
          </div>
          <div style={{ backgroundColor: "#1B3527", border: "1px solid #3B6B4F", borderRadius: 14, padding: 16, marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: 17 }}>
              <span>Joglo 03 • PWK-1042</span>
              <span style={{ color: "#FCA5A5" }}>BARU MASUK</span>
            </div>
            <div style={{ fontSize: 16, color: PALETTE.mint, marginTop: 8 }}>
              • 2× Kopi Susu Warga (Less Sugar)<br />
              • 1× Sate Maranggi (Sambal Pisah)
            </div>
          </div>
          <ul style={{ fontSize: 16, color: PALETTE.mint, lineHeight: 1.6, paddingLeft: 20, margin: 0 }}>
            <li>Filter stasiun: Bar, Dapur Panas, Pastry</li>
            <li>Klik item untuk melihat <strong>Standar Resep &amp; Takaran</strong></li>
            <li>Tombol <strong>Stok Menu (86)</strong> matikan menu habis seketika</li>
          </ul>
        </Card>

        <Card delay={26}>
          <div style={{ display: "inline-block", backgroundColor: PALETTE.primary, color: "#fff", padding: "5px 14px", borderRadius: 99, fontWeight: 800, fontSize: 14 }}>
            /display — Display Menu TV
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, margin: "12px 0" }}>
            Katalog Antrean &amp; Video Produk
          </div>
          <div style={{ backgroundColor: "#13261C", color: "#fff", borderRadius: 16, padding: 18, marginBottom: 14 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div style={{ backgroundColor: "#264D38", borderRadius: 10, padding: 14, textAlign: "center" }}>
                <div style={{ fontSize: 12, color: PALETTE.butter, fontWeight: 800 }}>VIDEO PRODUK</div>
                <div style={{ fontSize: 16, fontWeight: 800, marginTop: 6 }}>Matcha Cloud</div>
                <div style={{ fontSize: 18, fontWeight: 900, color: PALETTE.accent, marginTop: 4 }}>Rp32.000</div>
              </div>
              <div style={{ backgroundColor: "#fff", color: PALETTE.deep, borderRadius: 10, padding: 12, fontSize: 13, fontWeight: 700 }}>
                <div>Kopi Warga — 25rb</div>
                <div style={{ marginTop: 6 }}>Latte Cream — 40rb</div>
                <div style={{ marginTop: 6 }}>Sate Maranggi — 55rb</div>
              </div>
            </div>
          </div>
          <p style={{ fontSize: 16, color: PALETTE.muted, margin: 0, lineHeight: 1.5 }}>
            Sinkron otomatis setiap ada tambah/kurang menu, perubahan harga, promo aktif, dan jadwal event mendatang.
          </p>
        </Card>
      </div>
    </SceneFrame>
  );
};

/* ============================================================================
   SCENE 7: HR KARYAWAN, ABSENSI GPS/WAJAH & SLIP GAJI
   ============================================================================ */
const SceneHrPayroll: React.FC = () => {
  return (
    <SceneFrame
      chapterIndex={6}
      tag="Bab 08 • Manajemen SDM & Payroll"
      title="Absensi GPS + Deteksi Wajah di HP & Penggajian Karyawan"
      subtitle="Karyawan absen mandiri via /attendance, sedangkan Owner menghitung gaji bulanan & menerbitkan Slip Gaji di /dashboard/employees."
    >
      <div style={{ display: "grid", gridTemplateColumns: "5fr 7fr", gap: 28, flex: 1 }}>
        <Card delay={6} style={{ backgroundColor: PALETTE.deep, color: "#fff" }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: PALETTE.butter, textTransform: "uppercase" }}>
            Portal Mandiri HP (/attendance)
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, margin: "8px 0 18px 0" }}>
            Absen Masuk / Pulang Karyawan
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: "#86EFAC" }}>1. Login Kode + PIN Karyawan</div>
              <div style={{ fontSize: 15, color: PALETTE.mint, marginTop: 4 }}>Cukup masukkan Kode (mis. EMP-003) &amp; PIN pribadi di HP.</div>
            </div>
            <div style={{ backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: "#86EFAC" }}>2. Verifikasi GPS Geofencing &amp; Wajah</div>
              <div style={{ fontSize: 15, color: PALETTE.mint, marginTop: 4 }}>Validasi jarak radius lokasi kafe (Haversine) + foto selfie verifikasi wajah otomatis.</div>
            </div>
            <div style={{ backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: PALETTE.butter }}>3. Unduh Slip Gaji PDF Pribadi</div>
              <div style={{ fontSize: 15, color: PALETTE.mint, marginTop: 4 }}>Karyawan dapat mengunduh Slip Gaji resmi setiap bulan langsung dari ponselnya.</div>
            </div>
          </div>
        </Card>

        <Card delay={16} style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: 24, fontWeight: 800, marginBottom: 14 }}>
              Dashboard HR &amp; Payroll Owner (/dashboard/employees)
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 18 }}>
              {[
                { title: "Daftar Karyawan", desc: "Atur gaji pokok, tunjangan, uang makan/hadir, tarif lembur & rekening bank." },
                { title: "Rekap Absensi Live", desc: "Pantau jam masuk/pulang, foto selfie, jarak meter GPS, keterlambatan & izin." },
                { title: "Hitung Payroll Otomatis", desc: "1-klik hitung gaji bulanan + tambah Bonus/Kasbon → status Draft → Approved → Paid." },
                { title: "Cetak & Kirim Slip Gaji", desc: "Cetak slip gaji berkop logo kafe atau kirim ringkasannya via WhatsApp 1 klik." },
              ].map((box) => (
                <div key={box.title} style={{ backgroundColor: PALETTE.bg, border: `1px solid ${PALETTE.border}`, borderRadius: 14, padding: 16 }}>
                  <div style={{ fontSize: 18, fontWeight: 800 }}>{box.title}</div>
                  <div style={{ fontSize: 15, color: PALETTE.muted, marginTop: 4, lineHeight: 1.4 }}>{box.desc}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ backgroundColor: PALETTE.mint, borderRadius: 14, padding: 16, fontSize: 17, fontWeight: 700 }}>
            Terintegrasi Langsung ke Akuntansi: Beban gaji berstatus <strong>Approved / Paid</strong> otomatis tercatat sebagai beban payroll pada Laporan Laba Rugi (P&amp;L).
          </div>
        </Card>
      </div>
    </SceneFrame>
  );
};

/* ============================================================================
   SCENE 8: LAPORAN KEUANGAN P&L & CLOSING
   ============================================================================ */
const SceneFinancialReports: React.FC = () => {
  const rows = [
    { label: "1. Penjualan Kotor (Gross Sales)", val: "Rp18.450.000", bold: false },
    { label: "2. (−) Diskon & Voucher Promo", val: "(Rp920.000)", neg: true },
    { label: "3. (=) Penjualan Bersih (Net Sales)", val: "Rp17.530.000", bold: true },
    { label: "4. (−) HPP Bahan Baku (Resep BOM)", val: "(Rp5.780.000)", neg: true },
    { label: "5. (=) Laba Kotor (Margin 67%)", val: "Rp11.750.000", bold: true, accent: true },
    { label: "6. (−) Beban Payroll & Biaya Operasional (OPEX)", val: "(Rp6.150.000)", neg: true },
    { label: "7. (=) LABA BERSIH OPERASIONAL", val: "Rp5.600.000", final: true },
  ];

  return (
    <SceneFrame
      chapterIndex={7}
      tag="Bab 09 & 10 • Akuntansi & Penutup"
      title="Laporan Keuangan Eksekutif & Laba Rugi (/dashboard/reports)"
      subtitle="100% transaksi nyata tanpa data simulasi — lengkap dengan pajak PBJT terpisah, rekonsiliasi shift, audit void & export 5-sheet."
    >
      <div style={{ display: "grid", gridTemplateColumns: "7fr 5fr", gap: 28, flex: 1 }}>
        <Card delay={6}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <div style={{ fontSize: 22, fontWeight: 800 }}>Struktur Laporan Laba Rugi (P&amp;L)</div>
            <span style={{ backgroundColor: PALETTE.mint, color: PALETTE.primaryDark, padding: "5px 12px", borderRadius: 8, fontWeight: 800, fontSize: 14 }}>
              PBJT Dipisahkan sbg Pajak
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {rows.map((r) => (
              <div
                key={r.label}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: r.final ? "14px 16px" : "10px 14px",
                  borderRadius: 12,
                  backgroundColor: r.final
                    ? PALETTE.mint
                    : r.bold
                    ? PALETTE.bg
                    : "transparent",
                  border: r.final ? `2px solid ${PALETTE.primary}` : `1px solid ${PALETTE.border}`,
                  fontSize: r.final ? 19 : 16,
                  fontWeight: r.final || r.bold ? 800 : 600,
                  color: r.neg ? "#DC2626" : r.accent ? PALETTE.primaryDark : PALETTE.deep,
                }}
              >
                <span>{r.label}</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{r.val}</span>
              </div>
            ))}
          </div>
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <Card delay={14}>
            <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 10 }}>
              Audit Lengkap &amp; Export 1 Klik
            </div>
            <ul style={{ fontSize: 17, color: PALETTE.muted, lineHeight: 1.65, paddingLeft: 20, margin: 0 }}>
              <li><strong>Export Excel (5 Sheet):</strong> P&amp;L, Metode Bayar &amp; Shift, Menu &amp; Kategori, OPEX &amp; Payroll, Rincian Transaksi.</li>
              <li><strong>Cetak / PDF A4:</strong> Laporan eksekutif berkop logo kafe siap presentasi.</li>
              <li><strong>Rekonsiliasi Shift &amp; Audit Void:</strong> Lacak selisih kas laci dan seluruh pembatalan order.</li>
            </ul>
          </Card>

          <Card delay={24} style={{ backgroundColor: PALETTE.deep, color: "#fff", flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: PALETTE.butter, textTransform: "uppercase", letterSpacing: "0.08em" }}>
              Sistem Siap Operasional
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, margin: "8px 0" }}>
              Selamat Menggunakan CMS!
            </div>
            <div style={{ fontSize: 16, color: PALETTE.mint, lineHeight: 1.5 }}>
              Baca juga buku panduan lengkap versi cetak di:<br />
              <strong style={{ color: "#fff" }}>docs/Panduan-Lengkap-CMS.pdf</strong>
            </div>
          </Card>
        </div>
      </div>
    </SceneFrame>
  );
};

export const CmsTutorialVideo: React.FC = () => {
  let offset = 0;
  const starts = CHAPTERS.map((c) => {
    const from = offset;
    offset += c.duration;
    return { ...c, from };
  });

  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.bg }}>
      <Sequence from={starts[0].from} durationInFrames={starts[0].duration}>
        <SceneIntro />
      </Sequence>
      <Sequence from={starts[1].from} durationInFrames={starts[1].duration}>
        <SceneLoginRoles />
      </Sequence>
      <Sequence from={starts[2].from} durationInFrames={starts[2].duration}>
        <SceneSettings />
      </Sequence>
      <Sequence from={starts[3].from} durationInFrames={starts[3].duration}>
        <SceneCatalog />
      </Sequence>
      <Sequence from={starts[4].from} durationInFrames={starts[4].duration}>
        <SceneGuestFlow />
      </Sequence>
      <Sequence from={starts[5].from} durationInFrames={starts[5].duration}>
        <ScenePosKdsDisplay />
      </Sequence>
      <Sequence from={starts[6].from} durationInFrames={starts[6].duration}>
        <SceneHrPayroll />
      </Sequence>
      <Sequence from={starts[7].from} durationInFrames={starts[7].duration}>
        <SceneFinancialReports />
      </Sequence>
    </AbsoluteFill>
  );
};
