import { NextResponse, type NextRequest } from "next/server";

/**
 * Frontend Local-Network Guard for POS (/pos), KDS (/kds), and Counter Display (/display).
 * Active when env `LOCK_POS_KDS_LOCAL=true` (recommended whenever the public cafe website is hosted online!).
 * Public website (`/`), booking (`/booking`), and customer QR menu (`/m/...`) remain 100% open to everyone.
 */
function isLocalOrAllowedIp(ip: string, extraAllowed: string[]): boolean {
  const clean = ip.trim().replace(/^::ffff:/, "");
  if (!clean || clean === "127.0.0.1" || clean === "::1" || clean === "localhost") {
    return true;
  }
  if (extraAllowed.some((rule) => rule && (clean === rule || clean.startsWith(rule)))) {
    return true;
  }
  if (clean.startsWith("10.") || clean.startsWith("192.168.")) return true;
  if (clean.startsWith("172.")) {
    const second = Number(clean.split(".")[1]);
    if (second >= 16 && second <= 31) return true;
  }
  // Tailscale / CGNAT VPN range 100.64.0.0/10
  if (clean.startsWith("100.")) {
    const second = Number(clean.split(".")[1]);
    if (second >= 64 && second <= 127) return true;
  }
  return false;
}

export function middleware(req: NextRequest) {
  const lockEnabled = process.env.LOCK_POS_KDS_LOCAL === "true";
  if (!lockEnabled) {
    return NextResponse.next();
  }

  const forwardedFor = req.headers.get("cf-connecting-ip")
    || req.headers.get("x-forwarded-for")?.split(",")[0]
    || req.headers.get("x-real-ip")
    || "127.0.0.1";

  const extraAllowed = (process.env.ALLOWED_STAFF_IPS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!isLocalOrAllowedIp(forwardedFor, extraAllowed)) {
    return new NextResponse(
      `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"/><title>Akses Lokal Kafe</title></head><body style="font-family:system-ui,sans-serif;background:#13261C;color:#FDFCF6;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;margin:0"><div style="max-width:460px;background:#1F3A2B;border:2px solid #5D9668;border-radius:20px;padding:28px;text-align:center"><h1 style="margin:0 0 8px;font-size:20px;color:#FEF5D4">🔒 Akses Khusus Jaringan Lokal Kafe</h1><p style="font-size:13px;line-height:1.6;color:#E5F3E7">Halaman Kasir (POS), Layar Dapur (KDS), dan Display TV dikunci khusus Wi-Fi / LAN internal kafe agar tidak dapat disalahgunakan dari internet publik.</p><a href="/" style="display:inline-block;margin-top:14px;background:#EE6C4D;color:#fff;padding:10px 18px;border-radius:12px;text-decoration:none;font-weight:700;font-size:13px">Kembali ke Website Kafe</a></div></body></html>`,
      {
        status: 403,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/pos/:path*", "/kds/:path*", "/display/:path*"],
};
