const DEVICE_STORAGE_KEY = "mycaffe_authorized_device_v1";

export interface StoredDeviceAuth {
  device_id: string;
  device_name: string;
  scope: "pos" | "kds" | "both" | string;
  device_token: string;
  paired_at: string;
}

export function getStoredDevice(): StoredDeviceAuth | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DEVICE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredDeviceAuth;
  } catch {
    return null;
  }
}

export function getDeviceToken(): string | null {
  return getStoredDevice()?.device_token || null;
}

export function saveStoredDevice(device: StoredDeviceAuth): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DEVICE_STORAGE_KEY, JSON.stringify(device));
}

export function clearStoredDevice(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(DEVICE_STORAGE_KEY);
}
