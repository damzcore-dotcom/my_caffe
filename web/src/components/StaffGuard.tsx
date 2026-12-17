"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Lock, LogOut, ShieldAlert } from "lucide-react";
import {
  clearStoredSession,
  getDefaultRouteForRole,
  getRoleLabel,
  getStoredSession,
  type RoleCode,
  type StoredSession,
} from "@/lib/auth";

interface StaffGuardProps {
  allowedRoles: RoleCode[];
  areaName: string;
  children: (session: StoredSession, logout: () => void) => React.ReactNode;
}

export function StaffGuard({
  allowedRoles,
  areaName,
  children,
}: StaffGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<StoredSession | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const current = getStoredSession();
    if (!current) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    setSession(current);
    setChecked(true);
  }, [pathname, router]);

  function handleLogout() {
    clearStoredSession();
    // Redirect cleanly to /login without ?next=... so the next user
    // always lands on their own role's default home page.
    router.replace("/login");
  }

  if (!checked || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#E5F3E7] p-6 text-[#1F3A2B]">
        <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-[#B8DABF] bg-white px-8 py-6 text-center shadow-sm">
          <Lock className="h-8 w-8 text-[#5D9668]" />
          <p className="text-sm font-semibold text-[#1F3A2B]">
            Memeriksa otorisasi akses {areaName}...
          </p>
        </div>
      </div>
    );
  }

  const permitted =
    session.user.role === "super_admin" ||
    allowedRoles.includes(session.user.role);

  if (!permitted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FDFCF6] p-6 text-[#1F3A2B]">
        <div className="w-full max-w-md rounded-2xl border-2 border-[#F3BFC2] bg-white p-6 text-center shadow-lg">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#FCE4E4] text-[#DC2626]">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="font-display mt-4 text-2xl font-extrabold">
            Akses Tidak Diizinkan
          </h1>
          <p className="mt-2 text-sm text-[#5C7265]">
            Akun Anda masuk sebagai{" "}
            <strong className="text-[#1F3A2B]">
              {session.user.full_name} ({getRoleLabel(session.user.role)})
            </strong>{" "}
            dan tidak memiliki hak akses ke area <strong>{areaName}</strong>.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              onClick={() =>
                router.replace(getDefaultRouteForRole(session.user.role))
              }
              className="w-full rounded-xl bg-[#5D9668] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#477A52]"
            >
              Kembali ke Area Kerja Saya
            </button>
            <button
              onClick={handleLogout}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#DCE7DD] px-4 py-2.5 text-sm font-semibold text-[#5C7265] hover:bg-[#E5F3E7]"
            >
              <LogOut className="h-4 w-4" />
              Ganti Akun / Login Staf Lain
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children(session, handleLogout)}</>;
}
