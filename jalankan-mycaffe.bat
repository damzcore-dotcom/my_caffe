@echo off
setlocal
cd /d "%~dp0"
title MyCaffe Launcher

echo ============================================================
echo   CMS (Caffe Management System) — Multi-Cabang Terpadu
echo ============================================================
echo.

REM 1. Pastikan binary backend Rust tersedia
if not exist "%~dp0backend\target\debug\mycaffe-backend.exe" (
    echo [1/4] Binary backend belum ditemukan. Membangun backend Rust...
    cargo build --manifest-path "%~dp0backend\Cargo.toml"
    if errorlevel 1 (
        echo [ERROR] Gagal membangun backend Rust.
        pause
        exit /b 1
    )
) else (
    echo [1/4] Binary backend Rust siap.
)

REM 2. Pastikan build produksi Next.js tersedia
if not exist "%~dp0web\.next\BUILD_ID" (
    echo [2/4] Build Next.js belum ditemukan. Membangun frontend...
    call pnpm.cmd --dir "%~dp0web" run build
    if errorlevel 1 (
        echo [ERROR] Gagal membangun frontend Next.js.
        pause
        exit /b 1
    )
) else (
    echo [2/4] Build Next.js siap.
)

REM 3. Jalankan Backend Rust di jendela terpisah (Port 8080 - localhost & LAN Wi-Fi)
echo [3/4] Menyalakan Backend Rust di http://0.0.0.0:8080 ...
start "MyCaffe Backend (Rust :8080)" /D "%~dp0" "%~dp0backend\target\debug\mycaffe-backend.exe"

REM 4. Jalankan Frontend Next.js di jendela terpisah (Port 3000 - localhost & LAN Wi-Fi)
echo [4/4] Menyalakan Frontend Next.js di http://0.0.0.0:3000 ...
start "MyCaffe Frontend (Next.js :3000)" /D "%~dp0web" cmd /k "title MyCaffe Frontend (Next.js :3000) && pnpm.cmd run start"

REM Deteksi IP LAN lokal untuk akses dari HP/Tablet/TV Display dalam 1 Wi-Fi
set "LAN_IP="
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do (
    if not defined LAN_IP (
        for /f "tokens=1" %%b in ("%%a") do set "LAN_IP=%%b"
    )
)

echo.
echo Menunggu server siap (4 detik)...
timeout /t 4 /nobreak >nul

echo Membuka aplikasi di browser...
start "" "http://127.0.0.1:3000"

echo.
echo ============================================================
echo   MyCaffe SUDAH BERJALAN! (Area Publik & Internal Terpisah)
echo ============================================================
echo   [PUBLIK / PELANGGAN]
echo   Website Publik   : http://127.0.0.1:3000
if defined LAN_IP echo   Akses LAN / Wi-Fi: http://%LAN_IP%:3000  (buka dari HP/Tablet/TV)
echo   Booking Online   : http://127.0.0.1:3000/booking
echo   QR Meja 12       : http://127.0.0.1:3000/m/purwakarta/M12  (PIN: 4821)
echo.
echo   [INTERNAL STAF & OWNER - WAJIB LOGIN]
echo   Login Staf/Owner : http://127.0.0.1:3000/login
echo   Dashboard Owner  : http://127.0.0.1:3000/dashboard           (PIN: 9999)
echo   Atur Landing Page: http://127.0.0.1:3000/dashboard/landing   (PIN: 9999)
echo   Atur Struk Kasir : http://127.0.0.1:3000/dashboard/receipt   (PIN: 9999)
echo   Kelola Menu      : http://127.0.0.1:3000/dashboard/menus     (PIN: 9999)
echo   Kelola Stok      : http://127.0.0.1:3000/dashboard/inventory (PIN: 9999)
echo   Payment & Promo  : http://127.0.0.1:3000/dashboard/settings  (PIN: 9999)
echo   Denah & Booking  : http://127.0.0.1:3000/dashboard/tables    (PIN: 1122)
echo   Kasir / POS      : http://127.0.0.1:3000/pos                 (PIN: 1234)
echo   Layar Dapur KDS  : http://127.0.0.1:3000/kds                 (PIN: 5678)
echo   Portal Karyawan  : http://127.0.0.1:3000/attendance          (Absen GPS/Face & Slip Gaji)
echo   HR & Payroll     : http://127.0.0.1:3000/dashboard/employees (PIN: 9999)
echo   Laporan P&L      : http://127.0.0.1:3000/dashboard/reports   (PIN: 9999)
echo   API Health       : http://127.0.0.1:8080/health
echo ============================================================
echo   Untuk mematikan kedua server, klik dua kali: hentikan-mycaffe.bat
echo.
timeout /t 5 >nul
endlocal
