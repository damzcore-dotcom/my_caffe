# MyCaffe — Platform SaaS Kafe Multi-Cabang

Implementasi dari [`master-plan-saas-kafe-multi-cabang.md`](./master-plan-saas-kafe-multi-cabang.md) dengan identitas visual **Botanical Classic & Warm Brass** (`#12291F`, `#1A3529`, `#F6F7F2`, `#C9A24B`, tipografi `Fraunces` + `Manrope`).

## Struktur Proyek

```text
├── backend/                  # Rust Modular Monolith (Axum, Tokio, SQLx, WebSocket)
│   ├── migrations/
│   │   ├── 0001_initial_schema.sql   # 20 tabel inti + anti-overlap EXCLUDE USING gist
│   │   ├── 0002_rls_policies.sql     # PostgreSQL Row-Level Security multi-tenant
│   │   └── 0003_seed_demo.sql        # Data seed multi-tenant (Kopi Botani & Senja Roastery)
│   └── src/
│       ├── modules/          # auth, tenant, menu, table_session, booking, order, payment, promo, stock, report, ws
│       ├── models.rs         # Entitas domain & event WebSocket
│       ├── state.rs          # AppState + seeded multi-tenant store + PG pool
│       └── lib.rs            # Router HTTP/WS + integration tests
├── web/                      # Next.js (TypeScript) + Tailwind CSS (PWA-ready)
│   └── src/app/
│       ├── page.tsx                  # 1. Website Publik & Landing Page (/)
│       ├── m/[cabang]/[meja]/        # 2. Halaman QR Meja Pelanggan (/m/kemang/M12)
│       ├── pos/                      # 3. Layar Kasir / POS (/pos)
│       ├── kds/                      # 4. Layar Dapur / KDS Dark Mode (/kds)
│       ├── dashboard/tables/         # 5. Manajemen Meja & Booking (/dashboard/tables)
│       └── dashboard/                # 6. Dashboard Multi-Cabang Owner (/dashboard)
├── docker-compose.yml        # PostgreSQL 18 + Redis 7
└── .env.example
```

## Cara Menjalankan

### 1. Backend (Rust Axum — Port 8080)
Secara default berjalan dalam mode **zero-setup seeded memory** (langsung siap pakai tanpa Docker). Untuk menggunakan PostgreSQL + RLS, jalankan `docker compose up -d` lalu set `STORAGE_MODE=postgres` dan `DATABASE_URL`.

```powershell
cargo run --manifest-path backend/Cargo.toml
```

Jalankan pengujian otomatis (isolasi multi-tenant, keamanan PIN sesi QR, pengurangan stok resep, anti-tabrakan booking, MDR QRIS Okt 2026 & webhook HMAC-SHA256 idempoten):

```powershell
cargo test --manifest-path backend/Cargo.toml
```

### 2. Frontend (Next.js — Port 3000)

```powershell
pnpm --dir web install
pnpm --dir web dev
```

## Akun Demo & Pintasan Layar

- **Owner Kopi Botani:** `owner@kopibotani.id` / `password123` (PIN `9999`)
- **Kasir Kemang:** `kasir@kopibotani.id` / `password123` (PIN `1234`)
- **Owner Tenant 2 (Uji Isolasi):** `owner@senjaroastery.id` / `password123`
- **Sesi QR Meja 12 Aktif:** `/m/kemang/M12` (PIN sesi: `4821`, Kode promo: `BOTANI15` / `HAPPY20K`)
