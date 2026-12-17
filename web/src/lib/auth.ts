export type RoleCode =
  | "super_admin"
  | "owner"
  | "branch_manager"
  | "cashier"
  | "kitchen"
  | "waiter"
  | "display"
  | "customer";

export interface AuthUser {
  id: string;
  tenant_id?: string | null;
  branch_id?: string | null;
  role: RoleCode;
  full_name: string;
  email: string;
  totp_enabled: boolean;
}

export interface StoredSession {
  access_token: string;
  user: AuthUser;
}

const STORAGE_KEY = "mycaffe_staff_session_v1";

export function getStoredSession(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}

export function getDefaultRouteForRole(role: RoleCode): string {
  switch (role) {
    case "owner":
    case "super_admin":
      return "/dashboard";
    case "branch_manager":
      return "/dashboard/tables";
    case "cashier":
      return "/pos";
    case "kitchen":
      return "/kds";
    case "display":
      return "/display";
    case "waiter":
      return "/dashboard/tables";
    default:
      return "/";
  }
}

/**
 * Validates whether a logged-in role is authorized to open a requested `next` path.
 * Prevents redirecting a newly logged-in user (e.g. Cashier or Kitchen) into an
 * unauthorized route left over in `?next=...` from a previous session or deep link.
 */
export function canRoleAccessPath(role: RoleCode, path: string): boolean {
  if (role === "super_admin") return true;
  if (!path.startsWith("/") || path.startsWith("//")) return false;

  if (path.startsWith("/dashboard/tables")) {
    return (
      role === "owner" ||
      role === "branch_manager" ||
      role === "cashier" ||
      role === "waiter"
    );
  }
  if (path.startsWith("/dashboard")) {
    return role === "owner" || role === "branch_manager";
  }
  if (path.startsWith("/pos")) {
    return role === "cashier" || role === "branch_manager" || role === "owner";
  }
  if (path.startsWith("/kds")) {
    return role === "kitchen" || role === "branch_manager" || role === "owner";
  }
  if (path.startsWith("/display")) {
    return (
      role === "display" ||
      role === "cashier" ||
      role === "branch_manager" ||
      role === "owner"
    );
  }
  if (role === "display") {
    return false;
  }
  return true;
}

export function getRoleLabel(role: RoleCode): string {
  const map: Record<RoleCode, string> = {
    super_admin: "Super Admin",
    owner: "Owner",
    branch_manager: "Manajer Cabang",
    cashier: "Kasir",
    kitchen: "Dapur / Barista",
    waiter: "Pelayan",
    display: "Display Menu TV",
    customer: "Pelanggan",
  };
  return map[role] || role;
}
