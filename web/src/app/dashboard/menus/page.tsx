"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Edit3,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { authFetch, BRANCH_KEMANG_ID, formatRp } from "@/lib/api";
import type { KitchenStation, RecipeIngredientSpec } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

interface AdminMenuView {
  id: string;
  sku: string;
  name: string;
  category: string;
  station: KitchenStation;
  description: string;
  base_price: number;
  effective_price: number;
  price_override?: number | null;
  cost_of_goods: number;
  prep_minutes: number;
  image_url: string;
  allergens: string[];
  recipe_specs?: RecipeIngredientSpec[];
  is_best_seller_pinned: boolean;
  is_available: boolean;
  stock_portion?: number | null;
  sales_30d: number;
}

const BRANCHES = [
  { id: "11111111-0001-0001-0001-111111111111", name: "Pendopo Coffee Purwakarta (Sadang)" },
  { id: "11111111-0002-0002-0002-111111111111", name: "Pendopo Coffee Situ Buleud" },
  { id: "11111111-0003-0003-0003-111111111111", name: "Pendopo Coffee Karawang" },
];

export default function AdminMenusPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Kelola Menu & Harga"
    >
      {(session, logout) => (
        <AdminMenusContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function AdminMenusContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const [branchId, setBranchId] = useState(BRANCH_KEMANG_ID);
  const [menus, setMenus] = useState<AdminMenuView[]>([]);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminMenuView | null>(null);

  // Form fields
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Artisan Tea");
  const [station, setStation] = useState<KitchenStation>("bar");
  const [description, setDescription] = useState("");
  const [basePrice, setBasePrice] = useState(38000);
  const [branchOverride, setBranchOverride] = useState<string>("");
  const [cogs, setCogs] = useState(14000);
  const [prepMins, setPrepMins] = useState(5);
  const [stockPortion, setStockPortion] = useState(25);
  const [imageUrl, setImageUrl] = useState("");
  const [bestSeller, setBestSeller] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadMenus = useCallback(async () => {
    try {
      const data = await authFetch<AdminMenuView[]>(
        `/admin/menus?branch_id=${branchId}`
      );
      setMenus(data);
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat daftar menu",
      });
    }
  }, [branchId]);

  useEffect(() => {
    loadMenus();
  }, [loadMenus]);

  function openCreate() {
    setEditing(null);
    setName("");
    setCategory("Artisan Tea");
    setStation("bar");
    setDescription("");
    setBasePrice(38000);
    setBranchOverride("");
    setCogs(14000);
    setPrepMins(5);
    setStockPortion(25);
    setImageUrl("");
    setBestSeller(false);
    setModalOpen(true);
  }

  function openEdit(m: AdminMenuView) {
    setEditing(m);
    setName(m.name);
    setCategory(m.category);
    setStation(m.station);
    setDescription(m.description);
    setBasePrice(m.base_price);
    setBranchOverride(m.price_override ? String(m.price_override) : "");
    setCogs(m.cost_of_goods);
    setPrepMins(m.prep_minutes);
    setStockPortion(m.stock_portion ?? 20);
    setImageUrl(m.image_url);
    setBestSeller(m.is_best_seller_pinned);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      if (editing) {
        await authFetch(`/admin/menus/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name,
            category,
            station,
            description,
            base_price: Number(basePrice),
            cost_of_goods: Number(cogs),
            prep_minutes: Number(prepMins),
            image_url: imageUrl || undefined,
            is_best_seller_pinned: bestSeller,
          }),
        });
        await authFetch(`/menus/${editing.id}/availability`, {
          method: "PATCH",
          body: JSON.stringify({
            branch_id: branchId,
            is_available: editing.is_available,
            stock_portion: Number(stockPortion),
            price_override: branchOverride.trim() ? Number(branchOverride) : null,
          }),
        });
        setNotice({ type: "ok", text: `Menu "${name}" & harga cabang berhasil diperbarui!` });
      } else {
        await authFetch("/admin/menus", {
          method: "POST",
          body: JSON.stringify({
            name,
            category,
            station,
            description,
            base_price: Number(basePrice),
            cost_of_goods: Number(cogs),
            prep_minutes: Number(prepMins),
            image_url: imageUrl || undefined,
            is_best_seller_pinned: bestSeller,
            initial_stock_portion: Number(stockPortion),
            branch_id: branchId,
          }),
        });
        setNotice({ type: "ok", text: `Menu baru "${name}" berhasil ditambahkan!` });
      }
      setModalOpen(false);
      await loadMenus();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menyimpan menu",
      });
    } finally {
      setSaving(false);
    }
  }

  async function toggleAvailability(m: AdminMenuView) {
    try {
      await authFetch(`/menus/${m.id}/availability`, {
        method: "PATCH",
        body: JSON.stringify({
          branch_id: branchId,
          is_available: !m.is_available,
          stock_portion: m.stock_portion,
          price_override: m.price_override ?? null,
        }),
      });
      await loadMenus();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal mengubah status menu",
      });
    }
  }

  async function handleDelete(m: AdminMenuView) {
    if (!confirm(`Hapus menu "${m.name}" dari katalog merek?`)) return;
    try {
      await authFetch(`/admin/menus/${m.id}`, { method: "DELETE" });
      setNotice({ type: "ok", text: `Menu "${m.name}" dihapus.` });
      await loadMenus();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menghapus menu",
      });
    }
  }

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Kelola Daftar Menu & Harga Cabang"
      subtitle="Tambah menu baru, atur harga induk atau harga khusus per cabang, porsi harian, dan label Best Seller."
      headerRight={
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="w-full max-w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-semibold text-[#1F3A2B] sm:w-auto"
          >
            {BRANCHES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            onClick={openCreate}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#5D9668] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#477A52] sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            Tambah Menu Baru
          </button>
        </div>
      }
    >
      {notice && (
        <div
          className={`mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
            notice.type === "ok"
              ? "border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B]"
              : "border-[#F3BFC2] bg-[#FCE4E4] text-[#DC2626]"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup notifikasi"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Mobile Card List (No wide horizontal table scroll on phones) */}
      <div className="space-y-3 md:hidden">
        {menus.map((m) => {
          const margin =
            m.effective_price > 0
              ? Math.round(((m.effective_price - m.cost_of_goods) * 100) / m.effective_price)
              : 0;
          return (
            <div
              key={m.id}
              className="rounded-2xl border border-[#DCE7DD] bg-white p-3.5 shadow-2xs"
            >
              <div className="flex items-start gap-3">
                <img
                  src={m.image_url}
                  alt={m.name}
                  className="h-14 w-14 shrink-0 rounded-xl border border-[#DCE7DD] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate text-sm font-extrabold text-[#1F3A2B]">
                      {m.name}
                    </p>
                    <span className="tabular-nums shrink-0 text-sm font-extrabold text-[#EE6C4D]">
                      {formatRp(m.effective_price)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5C7265]">
                    {m.category} • {m.station} • Margin {margin}%
                  </p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#DCE7DD] pt-2.5">
                <button
                  onClick={() => toggleAvailability(m)}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                    m.is_available
                      ? "bg-[#E5F3E7] text-[#2F855A]"
                      : "bg-[#FCE4E4] text-[#DC2626]"
                  }`}
                >
                  {m.is_available
                    ? `Tersedia (${m.stock_portion ?? "∞"})`
                    : "Habis"}
                </button>
                <div className="flex items-center gap-1.5">
                  <Link
                    href={`/dashboard/recipes?menu=${m.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#F5DF98] bg-[#FEF5D4] px-2.5 py-1.5 text-xs font-bold text-[#92400E]"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Resep ({m.recipe_specs?.length || 0})
                  </Link>
                  <button
                    onClick={() => openEdit(m)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#B8DABF] bg-[#E5F3E7] px-2.5 py-1.5 text-xs font-bold text-[#1F3A2B]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  {session.user.role === "owner" && (
                    <button
                      onClick={() => handleDelete(m)}
                      className="rounded-lg border border-[#F3BFC2] bg-[#FCE4E4] p-1.5 text-[#DC2626]"
                      aria-label="Hapus Menu"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-2xl border border-[#DCE7DD] bg-white shadow-xs md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#DCE7DD] bg-[#E5F3E7]/70 text-[11px] uppercase tracking-wider text-[#477A52]">
              <tr>
                <th className="px-4 py-3.5">Menu</th>
                <th className="px-4 py-3.5">Kategori / Stasiun</th>
                <th className="px-4 py-3.5 text-right">Harga Induk</th>
                <th className="px-4 py-3.5 text-right">Harga Cabang</th>
                <th className="px-4 py-3.5 text-right">HPP / Margin</th>
                <th className="px-4 py-3.5 text-center">Porsi &amp; Status</th>
                <th className="px-4 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE7DD]">
              {menus.map((m) => {
                const margin =
                  m.effective_price > 0
                    ? Math.round(((m.effective_price - m.cost_of_goods) * 100) / m.effective_price)
                    : 0;
                return (
                  <tr key={m.id} className="hover:bg-[#FDFCF6]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={m.image_url}
                          alt={m.name}
                          className="h-12 w-12 rounded-xl object-cover border border-[#DCE7DD]"
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="font-bold text-[#1F3A2B]">{m.name}</p>
                            {m.is_best_seller_pinned && (
                              <span className="rounded bg-[#FEF5D4] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
                                Unggulan
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#5C7265]">{m.sku} • ~{m.prep_minutes} mnt</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[#1F3A2B]">{m.category}</span>
                      <span className="block text-[11px] uppercase text-[#5C7265]">{m.station}</span>
                    </td>
                    <td className="tabular-nums px-4 py-3 text-right font-semibold">
                      {formatRp(m.base_price)}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-right font-extrabold text-[#EE6C4D]">
                      {formatRp(m.effective_price)}
                      {m.price_override && (
                        <span className="block text-[10px] font-semibold text-[#5D9668]">
                          Override aktif
                        </span>
                      )}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-right">
                      <span className="text-[#5C7265]">{formatRp(m.cost_of_goods)}</span>
                      <span className="block font-bold text-[#2F855A]">{margin}% margin</span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => toggleAvailability(m)}
                        className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                          m.is_available
                            ? "bg-[#E5F3E7] text-[#2F855A] hover:bg-[#B8DABF]"
                            : "bg-[#FCE4E4] text-[#DC2626]"
                        }`}
                      >
                        {m.is_available
                          ? `Tersedia (${m.stock_portion ?? "∞"})`
                          : "Habis (Klik Aktifkan)"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/dashboard/recipes?menu=${m.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#F5DF98] bg-[#FEF5D4] px-2 py-1.5 text-[11px] font-bold text-[#92400E] hover:bg-[#F5DF98]"
                          title="Atur Resep Bahan (BOM) & HPP"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>{m.recipe_specs?.length || 0}</span>
                        </Link>
                        <button
                          onClick={() => openEdit(m)}
                          className="rounded-lg border border-[#B8DABF] bg-[#E5F3E7] p-2 text-[#1F3A2B] hover:bg-[#5D9668] hover:text-white"
                          title="Edit Menu & Harga"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {session.user.role === "owner" && (
                          <button
                            onClick={() => handleDelete(m)}
                            className="rounded-lg border border-[#F3BFC2] bg-[#FCE4E4] p-2 text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                            title="Hapus Menu"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSave}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
              <h2 className="font-display text-lg font-bold sm:text-xl">
                {editing ? `Edit Menu: ${editing.name}` : "Tambah Menu Baru"}
              </h2>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={() => setModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5C7265] hover:bg-[#E5F3E7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <label className="font-bold sm:col-span-2">
                Nama Menu
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Strawberry Matcha Cloud"
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                />
              </label>

              <label className="font-bold">
                Kategori
                <input
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                />
              </label>

              <label className="font-bold">
                Stasiun Dapur (KDS)
                <select
                  value={station}
                  onChange={(e) => setStation(e.target.value as KitchenStation)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                >
                  <option value="bar">Barista &amp; Bar</option>
                  <option value="pastry">Pastry &amp; Bakery</option>
                  <option value="hot_kitchen">Dapur Panas</option>
                </select>
              </label>

              <label className="font-bold">
                Harga Induk (Rp)
                <input
                  required
                  type="number"
                  min={0}
                  step={1000}
                  value={basePrice}
                  onChange={(e) => setBasePrice(Number(e.target.value))}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                />
              </label>

              <label className="font-bold">
                Harga Khusus Cabang Ini (Opsional)
                <input
                  type="number"
                  min={0}
                  step={1000}
                  placeholder="Kosong = ikut harga induk"
                  value={branchOverride}
                  onChange={(e) => setBranchOverride(e.target.value)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                />
              </label>

              <label className="font-bold">
                HPP / Modal (Rp)
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={cogs}
                  onChange={(e) => setCogs(Number(e.target.value))}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                />
              </label>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="font-bold">
                  Stok Porsi Cabang
                  <input
                    type="number"
                    min={0}
                    value={stockPortion}
                    onChange={(e) => setStockPortion(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                  />
                </label>
                <label className="font-bold">
                  Waktu Masak (mnt)
                  <input
                    type="number"
                    min={1}
                    value={prepMins}
                    onChange={(e) => setPrepMins(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                  />
                </label>
              </div>

              <label className="font-bold sm:col-span-2">
                Deskripsi Menu
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2"
                />
              </label>

              <div className="space-y-1.5 font-bold sm:col-span-2">
                <p>Foto Menu (Upload dari Komputer atau URL)</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="https://... atau upload file"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    className="min-w-[180px] flex-1 rounded-xl border border-[#DCE7DD] bg-white px-3 py-2 font-normal"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#5D9668] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#477A52]">
                    <Upload className="h-3.5 w-3.5" />
                    Upload Foto
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const dataBase64 = await new Promise<string>((resolve, reject) => {
                            const r = new FileReader();
                            r.onload = () => resolve(String(r.result));
                            r.onerror = () => reject(new Error("Gagal membaca file"));
                            r.readAsDataURL(f);
                          });
                          const res = await authFetch<{ url: string }>("/admin/upload-image", {
                            method: "POST",
                            body: JSON.stringify({ filename: f.name, data_base64: dataBase64 }),
                          });
                          setImageUrl(res.url);
                        } catch {
                          // ignore
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 font-bold sm:col-span-2">
                <input
                  type="checkbox"
                  checked={bestSeller}
                  onChange={(e) => setBestSeller(e.target.checked)}
                  className="h-4 w-4 accent-[#5D9668]"
                />
                Sematkan sebagai Best Seller (tampil di halaman depan)
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2 text-xs font-bold"
              >
                Batal
              </button>
              <button
                disabled={saving}
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#5D9668] px-5 py-2 text-xs font-semibold text-white hover:bg-[#477A52]"
              >
                <CheckCircle2 className="h-4 w-4" />
                {saving ? "Menyimpan..." : "Simpan Menu"}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
