# Master Plan SaaS Kafe Multi-Cabang

Disusun oleh Claude · 17 Desember 2026 · Diperbarui dengan Spesifikasi Desain UI/UX Final

## 1. Ringkasan dan tujuan

Sistem ini adalah platform SaaS untuk kafe: satu aplikasi yang dipakai banyak kafe, masing-masing dengan satu atau banyak cabang. Pelanggan bisa melihat menu, booking meja, memesan, dan membayar dari ponsel. Kasir, dapur, dan owner bekerja dari data yang sama.

| Untuk | Masalah | Solusi | Ukuran keberhasilan |
| --- | --- | --- | --- |
| Pelanggan | Antre, tidak tahu meja kosong, tidak tahu lama tunggu | Booking online, denah meja, estimasi pesanan | Waktu memesan di bawah 3 menit |
| Kasir dan dapur | Pesanan salah catat atau terlewat | Order digital langsung ke layar dapur | Salah pesanan di bawah 1% |
| Owner | Pendapatan dan stok tidak transparan | Stok terhubung resep, laporan per cabang | Selisih stok di bawah 3% |

Angka di kolom terakhir adalah target usulan, yang perlu dibandingkan dengan kondisi kafe sebelum memakai sistem.

**Asumsi:** backend dibangun dengan framework berbasis **Rust**.

## 2. Peran pengguna

| Peran | Akses utama |
| --- | --- |
| Super Admin (Anda) | Daftar kafe, paket langganan, tagihan, dukungan |
| Owner | Semua cabang miliknya, laporan, harga, promo, karyawan |
| Admin/Manajer cabang | Menu, stok, meja, booking, promo cabang |
| Kasir | Order, pembayaran, buka dan tutup shift |
| Dapur/Barista | Antrean pesanan, resep, status, stok habis |
| Pelayan | Antar pesanan, panggilan meja |
| Pelanggan | Menu, booking, order, bayar, lacak status (boleh tanpa akun) |

## 3. Modul fitur

### Pelanggan

* Menu interaktif berisi foto, varian (ukuran, gula, es), tambahan, info alergen, dan status habis secara real-time.
* Label Best Seller dihitung otomatis dari penjualan 30 hari, dan bisa disematkan manual oleh admin.
* Booking dengan pilihan cabang, tanggal, jam, jumlah orang, dan meja di denah. Pre-order dan pembayaran bisa dilakukan sekaligus.
* Estimasi waktu pesanan dan notifikasi saat siap.

### Kasir (POS)

* Order dine-in, take away, dan dari booking; pisah atau gabung tagihan.
* Pembayaran QRIS dan tunai, struk cetak atau digital.
* Buka dan tutup shift dengan hitung kas. Void dan refund butuh persetujuan manajer.

### Layar dapur (KDS)

* Tiket pesanan dipisah per stasiun (bar, dapur panas, pastry).
* Status: Diterima, Dibuat, Siap, Diantar. Warna berubah jika melewati batas waktu.
* Resep standar berisi takaran dan langkah tampil di tiket, sehingga hasil hidangan konsisten.
* Catatan alergi dan permintaan khusus ditonjolkan.

### Promo

Owner atau admin mengatur sendiri jenis promo (persen, nominal, beli 1 gratis 1, bundling, happy hour, voucher), periode, jam, cabang, kuota, minimal belanja, dan apakah promo boleh digabung. Harga akhir selalu dihitung di server.

### Stok dan laporan

* Setiap menu punya resep bahan. Penjualan mengurangi stok otomatis.
* Pembelian, bahan terbuang, transfer antar cabang, dan stok opname dicatat.
* Laporan penjualan, laba kotor per menu, jam ramai, kinerja promo, selisih stok, dan selisih kas, dengan ekspor Excel dan PDF.

## 4. Alur utama

### QR meja

1. Pelanggan memindai QR di meja, lalu halaman meja terbuka di browser tanpa instal aplikasi.
2. Kasir atau sistem membuka “sesi meja” untuk rombongan tersebut.
3. Halaman menampilkan info kafe, menu, promo, pesanan yang menunggu, sedang dibuat, dan selesai, serta total tagihan.
4. Pelanggan bisa menambah pesanan, memanggil pelayan, atau membayar.
5. Setelah lunas dan meja ditutup, sesi berakhir.

Agar orang yang menyimpan foto QR tidak bisa memesan dari rumah atau melihat tagihan orang lain, pesanan hanya berlaku pada sesi aktif, dan tamu baru memasukkan PIN sesi dari struk atau kasir.

### Booking dan pre-order

Pilih slot → pilih meja → pilih menu (opsional) → bayar DP atau penuh → terima kode booking → check-in → pesanan dikirim ke dapur sesuai jam kedatangan.

* Meja ditahan 10 menit selama pembayaran, lalu dilepas jika belum lunas.
* Database menolak dua booking pada meja dan waktu yang bertabrakan.
* Aturan terlambat, batal, dan pengembalian DP diatur tiap kafe dan ditampilkan sebelum membayar.

### Estimasi pesanan

Versi pertama cukup sederhana: waktu siap = antrean di stasiun + waktu masak menu terlama. Setelah data terkumpul beberapa bulan, sesuaikan dengan rata-rata aktual per jam.

## 5. Pembayaran QRIS

* **Di aplikasi:** server membuat QRIS dinamis sesuai nominal, pelanggan membayar, penyedia pembayaran mengirim notifikasi (webhook), status berubah lunas.
* **Di kasir:** QRIS dinamis tampil di layar pelanggan atau dicetak di struk. Kasir tidak perlu memeriksa tangkapan layar bukti bayar.
* Status lunas hanya berasal dari server penyedia pembayaran. Tanda tangan webhook diverifikasi, notifikasi ganda diabaikan, dan ada rekonsiliasi harian.
* Setiap kafe mendaftar merchant sendiri di penyedia jasa pembayaran berizin, sehingga dana masuk ke rekening kafe. Hindari menampung uang kafe di rekening Anda karena bisa memerlukan izin Bank Indonesia.
* Kandidat penyedia: Midtrans, Xendit, DOKU. Bandingkan biaya, waktu pencairan, dan dukungan banyak sub-merchant sebelum memilih.

Biaya MDR QRIS sejak 1 Oktober 2026 ([Kompas](https://www.kompas.com/tren/read/2026/08/19/110000365/mulai-1-oktober-2026-transaksi-qris-hingga-rp-500.000-bebas-mdr-ini), [Sismora](https://sismora.com/blog/cara-membuat-qris-untuk-usaha)):

| Kategori merchant | Bebas MDR sampai | Di atas batas itu |
| --- | --- | --- |
| Usaha mikro | Rp500.000 | 0,3% |
| Usaha kecil, menengah, besar | Rp100.000 | 0,7% |

MDR ditanggung merchant dan tidak boleh dibebankan ke pelanggan. Penyedia pembayaran mungkin punya biaya layanan lain, jadi cek kontraknya.

## 6. Arsitektur teknis

| Lapisan | Pilihan usulan |
| --- | --- |
| Backend | Rust dengan Axum, Tokio, SQLx |
| Database | PostgreSQL |
| Cache dan antrean | Redis |
| Real-time | WebSocket untuk dapur, kasir, dan halaman meja |
| Web pelanggan dan dashboard | Next.js (TypeScript), Tailwind CSS, bisa dipasang sebagai PWA |
| Aplikasi Android/iOS | Flutter, pada tahap lanjutan |
| Foto menu | Penyimpanan objek kompatibel S3 dan CDN |
| Operasional | Docker, CI/CD, server di region Jakarta, pemantauan error |

Mulai dengan **modular monolith**: satu layanan backend dengan modul terpisah (auth, tenant, menu, order, booking, pembayaran, stok, promo, laporan). Ini lebih murah dan mudah dirawat daripada microservices untuk tim kecil.

Rust cepat dan aman, tetapi programmer-nya lebih sulit dicari. Pastikan tim Anda sanggup merawatnya.

### Multi-tenant dan multi-cabang

* Struktur: Tenant (merek kafe) → Cabang → Meja, stok, shift, pesanan.
* Semua tabel milik kafe menyimpan `tenant_id`, diperkuat Row-Level Security PostgreSQL agar data antar kafe tidak bocor.
* Menu induk di tingkat merek, dengan harga dan ketersediaan yang bisa berbeda per cabang.
* Tiap kafe punya logo, warna, dan subdomain sendiri.

### Entitas data inti

`tenants`, `branches`, `users`, `roles`, `tables`, `table_sessions`, `bookings`, `menus`, `variants`, `recipes`, `ingredients`, `stock_movements`, `orders`, `order_items`, `payments`, `promos`, `shifts`, `subscriptions`, `audit_logs`.

### Keamanan dan keandalan

* Hak akses per peran, 2FA untuk owner dan super admin, PIN cepat untuk kasir.
* Audit log untuk perubahan harga, void, refund, dan stok.
* Kepatuhan UU Pelindungan Data Pribadi (UU 27/2022): minta data seperlunya dan jelaskan penggunaannya.
* Backup harian dan uji pemulihan berkala.
* Kasir tetap bisa mencatat order tunai saat internet putus, lalu sinkron otomatis. QRIS dinamis tetap butuh internet.
* Pajak restoran (PBJT) dan biaya layanan dapat diatur per cabang sesuai aturan daerah.

## 7. Desain UI/UX (Design System Final)

Seluruh antarmuka sistem—mulai dari Website Publik, Menu QR Pelanggan, Kasir (POS), Layar Dapur (KDS), Denah Meja, hingga Dashboard Owner—diselaraskan dalam satu identitas visual: **Botanical Classic & Warm Brass** (hangat, tenang, berkelas, dengan fokus pada fotografi hidangan dan keterbacaan operasional yang tinggi).

### 7.1 Design Tokens (Siap Eksekusi Tailwind / CSS)

| Token | Nilai Hex | Penggunaan Utama |
| --- | --- | --- |
| `--color-primary` | `#12291F` | Hijau botol pekat: Header, Sidebar, Latar KDS (Dark Mode), Teks judul utama |
| `--color-primary-surface` | `#1A3529` | Hijau botol sekunder: Kartu tiket di KDS, elemen aktif di sidebar |
| `--color-bg-canvas` | `#F6F7F2` | Putih kertas hangat: Latar belakang utama Website, Menu QR, POS, dan Dashboard |
| `--color-bg-card` | `#FFFFFF` | Putih bersih: Kartu menu, panel keranjang, tabel laporan |
| `--color-accent-brass` | `#C9A24B` | Kuningan elegan: Tombol CTA utama (Booking, Bayar QRIS), badge Best Seller, border aktif KDS |
| `--color-text-main` | `#12291F` | Teks utama di atas latar terang |
| `--color-text-muted` | `#5C6B64` | Deskripsi menu, label sekunder, metadata |
| `--color-border-subtle` | `#E2E5DC` | Garis pemisah tipis antar kartu dan tabel |
| `--color-status-success` | `#2E7D32` | Meja kosong, pembayaran lunas, status buka |
| `--color-status-warning` | `#D97706` | Reservasi / menunggu check-in, stok menipis, pesanan mendekati batas waktu |
| `--color-status-danger` | `#C62828` | Meja terisi, pesanan terlambat / prioritas tinggi, stok habis |
| `--color-status-info` | `#1E6091` | Pre-order siap diantar, status terkonfirmasi |

### 7.2 Tipografi & Tata Letak

* **Judul & Display:** `Fraunces` (Serif editorial yang hangat) untuk nama kafe, judul hero, dan heading utama.
* **UI & Isi:** `Manrope` (Sans-serif geometris yang bersih) untuk daftar menu, harga, tombol, tabel, dan angka.
* **Angka & Timer (KDS/POS):** Gunakan `tabular-nums` (`font-variant-numeric: tabular-nums`) agar harga, total tagihan, dan timer dapur sejajar rapi.
* **Sudut & Ruang:** Border radius konsisten (`8px`–`12px` untuk kartu, `6px`–`8px` untuk tombol), ruang bernapas lega, dan transisi halus (`150ms–200ms`) saat menambah keranjang atau mengubah status pesanan.

### 7.3 Spesifikasi Antarmuka per Layar

1. **Website Publik & Landing Page (`/`):**

   * *Top bar* hijau botol `#12291F` menampilkan daftar cabang aktif dan info promo.
   * *Navbar* berisi logo, navigasi (`Beranda`, `Menu Online`, `Booking Meja`, `Lokasi Cabang`, `Cerita Kami`), dropdown pilih cabang, dan tombol CTA kuningan `Booking Meja Sekarang`.
   * *Hero section* dua kolom: headline `Fraunces` + 2 tombol aksi (`Booking Meja & Pre-Order`, `Lihat Menu & Pesan QR`) di kiri; foto interior kafe besar di kanan dengan *floating widget* **Cek Meja & Booking** (pilih cabang, tanggal, jam, jumlah tamu).
   * Bagian bawah menampilkan **Menu Andalan Terlaris** per cabang yang dipilih.

2. **Halaman QR Meja Pelanggan (`/m/{cabang}/{meja}` — Mobile First):**

   * *Header* ringkas menampilkan nama kafe, cabang, status sesi (`Meja 12 • Sesi Aktif • PIN: 4821`), serta banner sambutan.
   * Tab navigasi 3 bagian: `Menu & Order`, `Booking Meja`, `Status Pesanan`.
   * Pencarian cepat + filter kategori horizontal (*pill buttons*).
   * Kartu menu bergaya buku menu dengan foto kotak membulat, badge `Best Seller` warna kuningan, deskripsi singkat, info varian, dan tombol `+ Tambah` atau stepper `- 1 +`.
   * *Sticky bottom bar* hijau botol `#12291F` berisi ringkasan item, total harga, tombol kuningan `Keranjang & Bayar QRIS`, serta tautan `Panggil Pelayan`.

3. **Layar Kasir / POS (`/pos` — Tablet Landscape / Desktop):**

   * *Top bar* hijau botol berisi nama kasir, info shift, kas tunai saat ini, pencarian menu/meja, switch mode (`Dine-In`, `Takeaway`, `Booking`), dan tombol `Tutup Shift`.
   * Area kiri (65%): kategori ikon + grid kartu menu dengan foto, harga, sisa stok real-time, dan stepper cepat.
   * Area kanan (35%): panel ringkasan pesanan aktif (nomor meja, sesi, daftar item + catatan, rincian Subtotal, PBJT, Service Charge, Diskon Promo, Total Tagihan) dan tombol aksi besar (`Split Bill`, `Void/Refund`, `Bayar Tunai`, `Bayar QRIS Dinamis` berwarna kuningan, `Kirim Dapur`, `Cetak Struk`). Target: proses bayar maksimal 3 ketukan.

4. **Layar Dapur / KDS (`/kds` — Monitor Landscape 16:9):**

   * Menggunakan **Dark Mode Hijau Botol** (`#12291F` sebagai latar utama, `#1A3529` untuk kartu tiket, dan aksen garis/tombol **Kuningan `#C9A24B`**) agar selaras dengan identitas merek sekaligus nyaman dibaca dari jarak 1–2 meter tanpa menyilaukan.
   * *Header*: Nama stasiun (`BARISTA & BAR` / `DAPUR PANAS`), filter status (`Semua`, `Diterima`, `Sedang Dibuat`, `Siap Diantar`), jam real-time, total antrean, dan rata-rata waktu masak.
   * *Grid Tiket Pesanan*: Menampilkan nomor meja/takeaway, timer berjalan, daftar menu dengan varian jelas, kotak sorotan untuk catatan khusus/alergi, serta tombol aksi satu ketuk (`MULAI PROSES`, `SIAP / SELESAI`, `TANDAI SELESAI / DIANTAR`).
   * *Footer Bar*: Menampilkan **Resep Cepat** (takaran standar bahan) untuk item yang dipilih serta indikator koneksi POS dan printer.

5. **Manajemen Meja & Booking (`/dashboard/tables` — Desktop/Tablet):**

   * *Toolbar* atas: pilih lantai/area (`Lantai 1 • Area Utama & Teras`, `Lantai 2 / VIP`), pemilih tanggal, ringkasan status meja (Total, Terisi, Reservasi, Kosong), dan tombol kuningan `+ Tambah Booking Baru`.
   * Panel kiri (30%): daftar booking hari ini dengan filter status (`Semua`, `Mendatang`, `Check-In`, `Selesai`), status DP, dan ringkasan pre-order.
   * Panel kanan (70%): **Denah Meja Interaktif** dengan kode warna jelas (Merah: Terisi, Amber/Kuningan: Reservasi, Hijau: Kosong, Biru: Pre-Order Siap). Klik meja memunculkan *popover* detail tamu dengan tombol `Check-In Tamu`, `Ubah Meja`, atau `Batal`.

6. **Dashboard Multi-Cabang Owner (`/dashboard` — Desktop):**

   * *Sidebar* kiri hijau botol `#12291F` dengan menu navigasi lengkap dan profil owner di bagian bawah.
   * *Filter bar*: pemilih cakupan cabang (`Semua Cabang` atau cabang tertentu), rentang tanggal, dan status paket SaaS.
   * 4 Kartu KPI utama: `Total Omzet`, `Total Transaksi`, `Booking & Reservasi`, dan `Peringatan Stok Bahan` (bahan kritis).
   * Visualisasi data: grafik batang **Perbandingan Omzet per Cabang** (aksen hijau botol & kuningan), tren jam ramai, daftar **Menu Terlaris (Top 5)**, dan tabel **Status Operasional Cabang Hari Ini** (status buka, kasir aktif, penjualan hari ini, okupansi meja, alert stok).

## 8. Tahapan pembangunan

Perkiraan untuk tim 3 orang penuh waktu (backend, frontend, desain merangkap QA). Ubah jadwal jika tim Anda berbeda.

| Tahap | Waktu | Hasil |
| --- | --- | --- |
| 0\. Riset dan desain | Minggu 1–4 | Wawancara 5–10 kafe, alur, prototipe |
| 1\. Fondasi | Minggu 5–8 | Tenant, cabang, peran, menu |
| 2\. MVP operasional | Minggu 9–16 | QR meja, order, KDS, kasir, QRIS |
| 3\. Pilot | Minggu 17–20 | Dipakai 1–2 kafe nyata, perbaikan |
| 4\. Booking dan promo | Minggu 21–26 | Denah meja, pre-order, DP, mesin promo |
| 5\. Stok dan laporan | Minggu 27–32 | Resep, stok, laporan multi-cabang |
| 6\. SaaS komersial | Minggu 33–38 | Pendaftaran mandiri, langganan, super admin |

Pesan, masak, dan bayar dikerjakan lebih dulu karena dipakai setiap hari dan paling cepat membuktikan manfaat.

## 9. Model bisnis dan pemasaran

Harga berikut hanya hipotesis awal untuk diuji lewat wawancara, bukan hasil riset pasar.

| Paket | Harga per cabang per bulan | Isi |
| --- | --- | --- |
| Starter | Rp149.000 | Menu digital, QR meja, kasir, QRIS |
| Pro | Rp349.000 | Starter + KDS, booking, promo |
| Bisnis | Rp599.000 | Pro + stok resep, laporan multi-cabang |

### Memperkenalkan ke kafe di kota Anda

1. Petakan 30 kafe dan catat cara mereka menerima pesanan sekarang.
2. Tawarkan pilot gratis 1–2 bulan ke 2 kafe, dengan kesepakatan mereka memberi masukan dan testimoni.
3. Demo langsung di meja kafe: pindai QR, pesan, lihat masuk ke dapur.
4. Sediakan bantuan memasukkan menu, pelatihan staf, dan stiker QR.
5. Setelah pilot, pakai angka nyata (waktu tunggu, salah pesanan) sebagai bahan jualan.

## 10. Risiko dan langkah berikutnya

| Risiko | Penanganan |
| --- | --- |
| Cakupan terlalu besar | Kunci MVP, tunda aplikasi native |
| Internet kafe tidak stabil | Mode offline kasir, koneksi cadangan |
| Staf enggan berubah | Layar sederhana, pelatihan singkat |
| Data resep tidak akurat | Stok opname rutin, mulai dari menu terlaris |
| Pesaing POS yang sudah mapan | Fokus pada booking, QR meja, dan layanan lokal |

**Langkah minggu ini:** wawancarai 5 pemilik kafe, pastikan siapa yang akan mengerjakan Rust, tentukan 2 calon kafe pilot, dan bandingkan 2–3 penyedia QRIS.

## 11. Website, dashboard, dan panduan mulai membangun

### Halaman website tiap kafe

| Halaman | Isi | Tahap |
| --- | --- | --- |
| Beranda | Foto suasana, menu andalan, booking cepat | MVP |
| Menu | Kategori, varian, alergen, stok habis | MVP |
| Booking | Denah meja, pre-order, DP | Tahap 4 |
| Cabang | Alamat, jam buka, kontak, peta | MVP |
| Cerita kami | Profil dan galeri | Setelah MVP |

### Menu dashboard

| Menu | Fungsi utama | Peran |
| --- | --- | --- |
| Ringkasan | Omzet, transaksi, jam ramai, stok menipis | Owner, Manajer |
| Pesanan dan booking | Status, riwayat, pembatalan | Manajer, Kasir |
| Menu, resep, stok | Harga per cabang, takaran, opname | Owner, Manajer |
| Promo | Jadwal, kuota, cabang | Owner, Manajer |
| Laporan | Penjualan, laba kotor, selisih kas, ekspor | Owner |
| Karyawan dan pengaturan | Peran, pajak, merchant QRIS | Owner |

### Struktur proyek

* `backend/` berisi Rust (Axum, SQLx) dengan modul `auth`, `tenant`, `menu`, `order`, `payment`, dan folder `migrations/`.
* `web/` berisi Next.js dengan area website publik, halaman meja, kasir, dapur, dan dashboard.
* `docker-compose.yml` menjalankan PostgreSQL dan Redis di komputer pengembang.

### API awal

| Endpoint | Fungsi |
| --- | --- |
| `POST /auth/login` | Masuk staf dan owner |
| `GET /public/{kafe}/{cabang}/menu` | Menu untuk website dan QR |
| `POST /table-sessions` | Membuka sesi meja |
| `POST /orders` | Membuat pesanan |
| `PATCH /orders/{id}/status` | Status dari dapur |
| `POST /payments/qris` | Membuat QRIS dinamis |
| `POST /webhooks/payment` | Konfirmasi lunas |
| `GET /ws/branches/{id}` | Pembaruan real-time |

### Urutan kerja empat minggu pertama fondasi

Ini setara dengan minggu 5–8 pada bagian 8, setelah riset dan desain.

| Minggu | Pekerjaan | Selesai jika |
| --- | --- | --- |
| 1 | Repo, Docker, migrasi database, CI | Proyek berjalan dengan satu perintah |
| 2 | Login, peran, tenant, cabang, RLS | Tes membuktikan data antar kafe terpisah |
| 3 | Menu, varian, unggah foto | Admin bisa mengelola menu |
| 4 | Website menu publik dan sesi meja | Pindai QR menampilkan menu cabang yang benar |

**Mulai dari sini:** buat repo, lalu tulis migrasi untuk `tenants`, `branches`, `users`, `roles`, `tables`, dan `menus` beserta aturan RLS-nya.