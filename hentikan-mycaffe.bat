@echo off
setlocal
title Menghentikan MyCaffe

echo ============================================================
echo   Menghentikan Server MyCaffe (Backend & Frontend)...
echo ============================================================
echo.

taskkill /IM mycaffe-backend.exe /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq MyCaffe Backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq MyCaffe Frontend*" /T /F >nul 2>&1

echo Semua server MyCaffe telah dihentikan.
echo.
timeout /t 3 >nul
endlocal
