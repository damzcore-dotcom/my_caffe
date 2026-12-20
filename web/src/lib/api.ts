import { getStoredSession } from "@/lib/auth";
import { getDeviceToken } from "@/lib/device";

export function getApiBase(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "");
  }
  if (typeof window !== "undefined") {
    const proto = window.location.protocol === "https:" ? "https:" : "http:";
    return `${proto}//${window.location.hostname}:8080`;
  }
  return "http://127.0.0.1:8080";
}

export function getWsBase(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return process.env.NEXT_PUBLIC_WS_URL.replace(/\/$/, "");
  }
  if (typeof window !== "undefined") {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${window.location.hostname}:8080`;
  }
  return "ws://127.0.0.1:8080";
}

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8080";

export const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL || "ws://127.0.0.1:8080";

export const DEFAULT_CAFE_SLUG = "pendopo-coffee";
export const DEFAULT_BRANCH_SLUG = "purwakarta";
export const BRANCH_KEMANG_ID = "11111111-0001-0001-0001-111111111111";

export async function apiFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const deviceToken = getDeviceToken();
  const deviceHeader: Record<string, string> = deviceToken
    ? { "X-Device-Token": deviceToken }
    : {};

  const res = await fetch(`${getApiBase()}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...deviceHeader,
      ...(options?.headers || {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      message = errJson?.error?.message || message;
    } catch {
      // ignore json parse errors
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export async function authFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const session = getStoredSession();
  const authHeader: Record<string, string> = session?.access_token
    ? { Authorization: `Bearer ${session.access_token}` }
    : {};

  return apiFetch<T>(path, {
    ...options,
    headers: {
      ...authHeader,
      ...(options?.headers || {}),
    },
  });
}

export function formatRp(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  })
    .format(amount)
    .replace("Rp\u00A0", "Rp")
    .replace("Rp ", "Rp");
}

export function formatElapsed(isoDate: string, nowMs: number): {
  label: string;
  minutes: number;
} {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(isoDate).getTime()) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    label: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
    minutes: mins,
  };
}

export function formatTimeWib(isoDate: string): string {
  return new Date(isoDate).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}
