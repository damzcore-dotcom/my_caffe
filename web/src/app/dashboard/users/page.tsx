"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/api";
import { getRoleLabel, type RoleCode } from "@/lib/auth";
import type { Branch } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

interface AdminUserView {
  id: string;
  tenant_id?: string | null;
  branch_id?: string | null;
  branch_name?: string | null;
  role: RoleCode;
  full_name: string;
  email: string;
  has_pin: boolean;
  is_active: boolean;
  totp_enabled: boolean;
}

const ROLE_BADGE: Record<string, string> = {
  owner: "bg-[#1F3A2B] text-[#FEF5D4]",
  branch_manager: "bg-[#E3F0FB] text-[#1D4ED8]",
  cashier: "bg-[#E5F3E7] text-[#2F855A]",
  kitchen: "bg-[#FEF5D4] text-[#92400E]",
  waiter: "bg-[#FCE4E4] text-[#C2410C]",
  display: "bg-[#E3F0FB] text-[#0369A1]",
};

export default function AdminUsersPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Pengaturan User & Staf"
    >
      {(session, logout) => (
        <AdminUsersContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function AdminUsersContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const isOwner =
    session.user.role === "owner" || session.user.role === "super_admin";

  const [users, setUsers] = useState<AdminUserView[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [cName, setCName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cRole, setCRole] = useState<RoleCode>("cashier");
  const [cBranchId, setCBranchId] = useState("");
  const [cPassword, setCPassword] = useState("");
  const [cPin, setCPin] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Edit / Reset modal
  const [editingUser, setEditingUser] = useState<AdminUserView | null>(null);
  const [eName, setEName] = useState("");
  const [eRole, setERole] = useState<RoleCode>("cashier");
  const [eBranchId, setEBranchId] = useState("");
  const [eResetPwd, setEResetPwd] = useState("");
  const [eResetPin, setEResetPin] = useState("");

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const loadData = useCallback(async () => {
    try {
      const [uRes, setRes] = await Promise.all([
        authFetch<AdminUserView[]>("/admin/users"),
        authFetch<{ branches: Branch[] }>("/admin/settings"),
      ]);
      setUsers(uRes);
      setBranches(setRes.branches);
      if (setRes.branches.length > 0 && !cBranchId) {
        setCBranchId(setRes.branches[0].id);
      }
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat daftar user",
      });
    }
  }, [cBranchId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredUsers = useMemo(
    () => users.filter((u) => (roleFilter === "all" ? true : u.role === roleFilter)),
    [users, roleFilter]
  );

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await authFetch<AdminUserView>("/admin/users", {
        method: "POST",
        body: JSON.stringify({
          full_name: cName,
          email: cEmail,
          role: cRole,
          branch_id: cRole === "owner" ? null : cBranchId || null,
          password: cPassword,
          cashier_pin: cPin.trim() || null,
        }),
      });
      setCreateOpen(false);
      setCName("");
      setCEmail("");
      setCPassword("");
      setCPin("");
      setNotice({
        type: "ok",
        text: `Akun staf "${created.full_name}" (${getRoleLabel(created.role)}) berhasil dibuat!`,
      });
      await loadData();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menambahkan user",
      });
    } finally {
      setSubmitting(false);
    }
  }

  function openEdit(u: AdminUserView) {
    setEditingUser(u);
    setEName(u.full_name);
    setERole(u.role);
    setEBranchId(u.branch_id || branches[0]?.id || "");
    setEResetPwd("");
    setEResetPin("");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSubmitting(true);
    try {
      await authFetch(`/admin/users/${editingUser.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: eName,
          role: eRole,
          branch_id: eRole === "owner" ? null : eBranchId || null,
          reset_password: eResetPwd.trim() || null,
          reset_pin: eResetPin.trim() || null,
        }),
      });
      setNotice({
        type: "ok",
        text: `Data & kredensial akun "${eName}" berhasil diperbarui!`,
      });
      setEditingUser(null);
      await loadData();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal memperbarui user",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(u: AdminUserView) {
    try {
      await authFetch(`/admin/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      setNotice({
        type: "ok",
        text: !u.is_active
          ? `Akun "${u.full_name}" diaktifkan kembali.`
          : `Akun "${u.full_name}" dinonaktifkan — langsung diblokir dari login & PIN!`,
      });
      await loadData();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal mengubah status user",
      });
    }
  }

  async function handleDeleteUser(u: AdminUserView) {
    if (
      !window.confirm(
        `Yakin ingin menghapus permanen akun staf "${u.full_name}" (${u.email})?`
      )
    ) {
      return;
    }
    try {
      await authFetch(`/admin/users/${u.id}`, { method: "DELETE" });
      setNotice({ type: "ok", text: `Akun "${u.full_name}" berhasil dihapus.` });
      await loadData();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menghapus user",
      });
    }
  }

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Pengaturan User & Hak Akses Staf"
      subtitle="Tambah akun Owner, Manajer Cabang, Kasir POS, Dapur/Barista KDS, dan Waiter — atur PIN cepat, reset sandi, atau nonaktifkan staf yang resign."
      headerRight={
        <button
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#DC5A3B]"
        >
          <Plus className="h-4 w-4" />
          Tambah User Staf
        </button>
      }
    >
      {/* Floating Fixed Toast */}
      {notice && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-2xl border-2 px-4 py-3.5 text-xs font-extrabold shadow-2xl ${
            notice.type === "ok"
              ? "border-[#5D9668] bg-[#1F3A2B] text-white"
              : "border-[#DC2626] bg-[#991B1B] text-white"
          }`}
        >
          {notice.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#86EFAC]" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#FEF5D4]" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[11px] uppercase tracking-wider text-[#FEF5D4]">
              {notice.type === "ok" ? "Berhasil" : "Perhatian"}
            </p>
            <p className="mt-0.5 leading-snug text-white">{notice.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-lg p-1 text-white/80 hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Role Summary Strip */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total Akun Staf", val: users.length, cls: "border-[#B8DABF] bg-[#E5F3E7]/70" },
          {
            label: "Staf Aktif",
            val: users.filter((u) => u.is_active).length,
            cls: "border-[#B7D5F0] bg-[#E3F0FB]/70",
          },
          {
            label: "Kasir & Dapur",
            val: users.filter((u) => u.role === "cashier" || u.role === "kitchen").length,
            cls: "border-[#F5DF98] bg-[#FEF5D4]/70",
          },
          {
            label: "Owner & Manajer",
            val: users.filter((u) => u.role === "owner" || u.role === "branch_manager").length,
            cls: "border-[#F3BFC2] bg-[#FCE4E4]/70",
          },
        ].map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl border-2 px-4 py-3.5 ${card.cls}`}
          >
            <p className="text-[11px] font-bold text-[#5C7265]">{card.label}</p>
            <p className="font-display tabular-nums mt-1 text-2xl font-extrabold text-[#1F3A2B]">
              {card.val}
            </p>
          </div>
        ))}
      </div>

      {/* Role Filter Pills */}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-extrabold">
        {[
          { id: "all", label: `Semua (${users.length})` },
          { id: "owner", label: "Owner" },
          { id: "branch_manager", label: "Manajer Cabang" },
          { id: "cashier", label: "Kasir POS" },
          { id: "kitchen", label: "Dapur / Barista" },
          { id: "display", label: "Display Menu TV" },
          { id: "waiter", label: "Pelayan / Waiter" },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setRoleFilter(f.id)}
            className={`rounded-full px-3.5 py-1.5 transition ${
              roleFilter === f.id
                ? "bg-[#5D9668] text-white shadow-xs"
                : "border border-[#DCE7DD] bg-white text-[#5C7265] hover:bg-[#E5F3E7]"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Users Grid */}
      <div className="grid gap-4 md:grid-cols-2">
        {filteredUsers.map((u) => {
          const isSelf = u.id === session.user.id;
          const canManageThis =
            isOwner || (u.role !== "owner" && u.role !== "branch_manager");
          return (
            <div
              key={u.id}
              className={`rounded-2xl border-2 bg-white p-5 shadow-2xs transition ${
                u.is_active ? "border-[#B8DABF]" : "border-[#F3BFC2] opacity-80"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold ${
                      u.is_active
                        ? "bg-[#5D9668] text-white"
                        : "bg-[#FCE4E4] text-[#DC2626]"
                    }`}
                  >
                    {u.full_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-base font-extrabold text-[#1F3A2B]">
                        {u.full_name}
                      </h3>
                      {isSelf && (
                        <span className="rounded-full bg-[#FEF5D4] px-2 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                          Anda
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-[#5C7265]">{u.email}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
                      <span
                        className={`rounded-full px-2.5 py-0.5 ${
                          ROLE_BADGE[u.role] || "bg-[#E5F3E7] text-[#1F3A2B]"
                        }`}
                      >
                        {getRoleLabel(u.role)}
                      </span>
                      <span className="rounded-full bg-[#FDFCF6] border border-[#DCE7DD] px-2.5 py-0.5 text-[#5C7265]">
                        {u.branch_name || "Semua Cabang"}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
                          u.has_pin
                            ? "bg-[#E5F3E7] text-[#2F855A]"
                            : "bg-[#FDFCF6] text-[#94A3B8]"
                        }`}
                      >
                        <KeyRound className="h-3 w-3" />
                        {u.has_pin ? "PIN Aktif" : "Tanpa PIN"}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 ${
                          u.is_active
                            ? "bg-[#E5F3E7] text-[#2F855A]"
                            : "bg-[#FCE4E4] text-[#DC2626]"
                        }`}
                      >
                        {u.is_active ? "● Aktif" : "● Nonaktif"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {canManageThis && (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#DCE7DD] pt-3 text-xs font-bold">
                  <button
                    onClick={() => openEdit(u)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3 py-1.5 text-[#1F3A2B] hover:bg-[#D5ECDA]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit / Reset Sandi &amp; PIN
                  </button>
                  {!isSelf && (
                    <button
                      onClick={() => handleToggleActive(u)}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 ${
                        u.is_active
                          ? "bg-[#FEF5D4] text-[#92400E] hover:bg-[#F5DF98]"
                          : "bg-[#5D9668] text-white hover:bg-[#477A52]"
                      }`}
                    >
                      {u.is_active ? (
                        <>
                          <UserX className="h-3.5 w-3.5" />
                          Nonaktifkan
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5" />
                          Aktifkan
                        </>
                      )}
                    </button>
                  )}
                  {isOwner && !isSelf && (
                    <button
                      onClick={() => handleDeleteUser(u)}
                      className="ml-auto inline-flex items-center gap-1 rounded-xl bg-[#FCE4E4] px-3 py-1.5 text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Info Banner: Onboarding Coffee Shop Baru */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#B7D5F0] bg-[#E3F0FB]/50 p-5 text-xs">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-sm font-extrabold text-[#1F3A2B]">
              Instalasi untuk Coffee Shop Baru (Zero Default Password)
            </p>
            <p className="mt-0.5 max-w-2xl text-[#5C7265]">
              Untuk instalasi baru pada kafe lain, jalankan backend dengan <code>FRESH_INSTALL=true</code> lalu buka halaman <code>/setup</code> menggunakan One-Time Setup Token dari terminal server untuk membuat akun Owner Admin pertama secara aman.
            </p>
          </div>
        </div>
      </div>

      {/* MODAL: TAMBAH USER STAF */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateUser}
            className="w-full max-w-lg rounded-3xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-[#5D9668]" />
                <h3 className="font-display text-lg font-extrabold">
                  Tambah Akun User / Staf Baru
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-[#5C7265] hover:bg-[#E5F3E7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="font-bold">
                  Nama Lengkap *
                  <input
                    required
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="Contoh: Rina Barista"
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
                <label className="font-bold">
                  Email Login *
                  <input
                    required
                    type="email"
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
                    placeholder="rina@pendopocoffee.id"
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="font-bold">
                  Peran / Hak Akses *
                  <select
                    value={cRole}
                    onChange={(e) => setCRole(e.target.value as RoleCode)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
                  >
                    {isOwner && <option value="owner">Owner (Akses Penuh)</option>}
                    {isOwner && <option value="branch_manager">Manajer Cabang</option>}
                    <option value="cashier">Kasir POS</option>
                    <option value="kitchen">Dapur / Barista (KDS)</option>
                    <option value="display">Display Menu TV (Khusus Layar TV)</option>
                    <option value="waiter">Pelayan / Waiter</option>
                  </select>
                </label>
                <label className="font-bold">
                  Penugasan Cabang
                  <select
                    disabled={cRole === "owner"}
                    value={cBranchId}
                    onChange={(e) => setCBranchId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold disabled:opacity-50"
                  >
                    {cRole === "owner" ? (
                      <option value="">Semua Cabang</option>
                    ) : (
                      branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="font-bold">
                  Kata Sandi Awal (Min. 8 karakter) *
                  <input
                    required
                    minLength={8}
                    type="password"
                    value={cPassword}
                    onChange={(e) => setCPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
                <label className="font-bold">
                  PIN Cepat Staf (4–6 digit, Opsional)
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={cPin}
                    onChange={(e) => setCPin(e.target.value.replace(/\D/g, ""))}
                    placeholder="Contoh: 2468"
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-mono"
                  />
                </label>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2 text-xs font-bold"
              >
                Batal
              </button>
              <button
                disabled={submitting}
                type="submit"
                className="rounded-xl bg-[#EE6C4D] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#DC5A3B] disabled:opacity-50"
              >
                {submitting ? "Menyimpan..." : "Buat Akun Staf"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: EDIT / RESET SANDI & PIN */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg rounded-3xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
              <div>
                <h3 className="font-display text-lg font-extrabold">
                  Edit User &amp; Reset Kredensial
                </h3>
                <p className="text-xs text-[#5C7265]">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg p-1 text-[#5C7265] hover:bg-[#E5F3E7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <label className="block font-bold">
                Nama Lengkap
                <input
                  required
                  value={eName}
                  onChange={(e) => setEName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="font-bold">
                  Peran
                  <select
                    value={eRole}
                    onChange={(e) => setERole(e.target.value as RoleCode)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold"
                  >
                    {isOwner && <option value="owner">Owner</option>}
                    {isOwner && <option value="branch_manager">Manajer Cabang</option>}
                    <option value="cashier">Kasir POS</option>
                    <option value="kitchen">Dapur / Barista (KDS)</option>
                    <option value="display">Display Menu TV (Khusus Layar TV)</option>
                    <option value="waiter">Pelayan / Waiter</option>
                  </select>
                </label>
                <label className="font-bold">
                  Cabang
                  <select
                    disabled={eRole === "owner"}
                    value={eBranchId}
                    onChange={(e) => setEBranchId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-bold disabled:opacity-50"
                  >
                    {eRole === "owner" ? (
                      <option value="">Semua Cabang</option>
                    ) : (
                      branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              </div>

              <div className="grid gap-3 border-t border-[#DCE7DD] pt-3 sm:grid-cols-2">
                <label className="font-bold">
                  Reset Kata Sandi Baru (Opsional)
                  <input
                    type="password"
                    minLength={8}
                    value={eResetPwd}
                    onChange={(e) => setEResetPwd(e.target.value)}
                    placeholder="Kosongkan jika tetap"
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                  />
                </label>
                <label className="font-bold">
                  Reset PIN Baru (4–6 digit)
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={eResetPin}
                    onChange={(e) => setEResetPin(e.target.value.replace(/\D/g, ""))}
                    placeholder="Kosongkan jika tetap"
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-mono"
                  />
                </label>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2 text-xs font-bold"
              >
                Batal
              </button>
              <button
                disabled={submitting}
                type="submit"
                className="rounded-xl bg-[#5D9668] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#477A52] disabled:opacity-50"
              >
                {submitting ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
