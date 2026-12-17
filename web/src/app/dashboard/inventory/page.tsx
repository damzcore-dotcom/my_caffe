"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  ClipboardCheck,
  Plus,
  X,
} from "lucide-react";
import { authFetch, BRANCH_KEMANG_ID, formatRp, formatTimeWib } from "@/lib/api";
import type { Ingredient } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

interface StockMovement {
  id: string;
  ingredient_name: string;
  movement_type: string;
  quantity_delta: number;
  notes?: string | null;
  created_at: string;
}

export default function AdminInventoryPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Kelola Stok Bahan"
    >
      {(session, logout) => (
        <AdminInventoryContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function AdminInventoryContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Add Ingredient form
  const [ingName, setIngName] = useState("");
  const [ingUnit, setIngUnit] = useState("gram");
  const [ingStock, setIngStock] = useState(1000);
  const [ingMin, setIngMin] = useState(300);
  const [ingCost, setIngCost] = useState(200);

  // Quick stock movement modal
  const [selectedIng, setSelectedIng] = useState<Ingredient | null>(null);
  const [moveType, setMoveType] = useState<"purchase" | "waste" | "opname_adjustment">("purchase");
  const [moveQty, setMoveQty] = useState(500);
  const [moveNotes, setMoveNotes] = useState("");

  const loadInventory = useCallback(async () => {
    try {
      const res = await authFetch<{
        ingredients: Ingredient[];
        recent_movements: StockMovement[];
      }>(`/branches/${BRANCH_KEMANG_ID}/inventory`);
      setIngredients(res.ingredients);
      setMovements(res.recent_movements);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  async function handleAddIngredient(e: React.FormEvent) {
    e.preventDefault();
    try {
      await authFetch(`/branches/${BRANCH_KEMANG_ID}/ingredients`, {
        method: "POST",
        body: JSON.stringify({
          name: ingName,
          unit: ingUnit,
          current_stock: Number(ingStock),
          min_threshold: Number(ingMin),
          unit_cost: Number(ingCost),
        }),
      });
      setNotice(`Bahan baku "${ingName}" berhasil ditambahkan.`);
      setAddOpen(false);
      setIngName("");
      await loadInventory();
    } catch {
      // ignore
    }
  }

  async function handleRecordMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedIng) return;
    const signedQty =
      moveType === "waste" ? -Math.abs(Number(moveQty)) : Number(moveQty);
    try {
      await authFetch(`/branches/${BRANCH_KEMANG_ID}/stock-movements`, {
        method: "POST",
        body: JSON.stringify({
          ingredient_id: selectedIng.id,
          movement_type: moveType,
          quantity_delta: signedQty,
          notes: moveNotes.trim() || `${moveType} via Panel Admin`,
        }),
      });
      setNotice(
        `Pergerakan stok ${selectedIng.name} (${signedQty > 0 ? "+" : ""}${signedQty} ${selectedIng.unit}) tercatat.`
      );
      setSelectedIng(null);
      setMoveNotes("");
      await loadInventory();
    } catch {
      // ignore
    }
  }

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Kelola Stok Bahan, Pembelian & Opname"
      subtitle="Stok berkurang otomatis dari resep saat ada penjualan. Catat pembelian, bahan terbuang (waste), atau stok opname di sini."
      headerRight={
        <button
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#DC5A3B]"
        >
          <Plus className="h-4 w-4" />
          Tambah Bahan Baku
        </button>
      }
    >
      {notice && (
        <div className="mb-5 flex items-center justify-between rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-4 py-3 text-xs font-bold text-[#1F3A2B]">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)}>✕</button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Ingredient Cards */}
        <section className="space-y-3 lg:col-span-7">
          {ingredients.map((ing) => {
            const low = ing.current_stock <= ing.min_threshold;
            return (
              <div
                key={ing.id}
                className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 p-4 shadow-2xs ${
                  low
                    ? "border-[#F3BFC2] bg-[#FCE4E4]/60"
                    : "border-[#B8DABF] bg-white"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base font-extrabold text-[#1F3A2B]">
                      {ing.name}
                    </h3>
                    {low && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#DC2626] px-2 py-0.5 text-[10px] font-bold text-white">
                        <AlertTriangle className="h-3 w-3" />
                        Stok Kritis
                      </span>
                    )}
                  </div>
                  <p className="tabular-nums mt-1 text-xs text-[#5C7265]">
                    Sisa:{" "}
                    <strong className="text-sm text-[#1F3A2B]">
                      {ing.current_stock.toFixed(0)} {ing.unit}
                    </strong>{" "}
                    • Min: {ing.min_threshold} {ing.unit} • Harga:{" "}
                    {formatRp(ing.unit_cost)}/{ing.unit}
                  </p>
                </div>

                <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto">
                  <button
                    onClick={() => {
                      setSelectedIng(ing);
                      setMoveType("purchase");
                      setMoveQty(500);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#5D9668] px-2.5 py-2 text-xs font-bold text-white hover:bg-[#477A52] sm:px-3"
                  >
                    <ArrowUpCircle className="h-3.5 w-3.5" />
                    Beli
                  </button>
                  <button
                    onClick={() => {
                      setSelectedIng(ing);
                      setMoveType("waste");
                      setMoveQty(50);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#F3BFC2] bg-[#FCE4E4] px-2.5 py-2 text-xs font-bold text-[#DC2626] sm:px-3"
                  >
                    <ArrowDownCircle className="h-3.5 w-3.5" />
                    Waste
                  </button>
                  <button
                    onClick={() => {
                      setSelectedIng(ing);
                      setMoveType("opname_adjustment");
                      setMoveQty(0);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#F5DF98] bg-[#FEF5D4] px-2.5 py-2 text-xs font-bold text-[#92400E] sm:px-3"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Opname
                  </button>
                </div>
              </div>
            );
          })}
        </section>

        {/* Recent Movements Log */}
        <section className="rounded-2xl border border-[#DCE7DD] bg-white p-5 lg:col-span-5">
          <h2 className="font-display text-lg font-extrabold">
            Riwayat Pergerakan Stok
          </h2>
          <p className="text-xs text-[#5C7265]">
            Termasuk pemotongan otomatis resep dari transaksi QR/POS
          </p>

          <div className="mt-4 space-y-2.5">
            {movements.length === 0 ? (
              <p className="rounded-xl bg-[#FDFCF6] p-4 text-center text-xs text-[#5C7265]">
                Belum ada pergerakan stok sesi ini. Coba lakukan pembelian atau buat pesanan di POS/QR!
              </p>
            ) : (
              movements.map((mv) => (
                <div
                  key={mv.id}
                  className="flex items-center justify-between rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#1F3A2B]">{mv.ingredient_name}</p>
                    <p className="text-[11px] text-[#5C7265]">
                      {mv.notes || mv.movement_type} • {formatTimeWib(mv.created_at)}
                    </p>
                  </div>
                  <span
                    className={`tabular-nums rounded-full px-2.5 py-0.5 font-extrabold ${
                      mv.quantity_delta >= 0
                        ? "bg-[#E5F3E7] text-[#2F855A]"
                        : "bg-[#FCE4E4] text-[#DC2626]"
                    }`}
                  >
                    {mv.quantity_delta >= 0 ? "+" : ""}
                    {mv.quantity_delta.toFixed(0)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Add Ingredient Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAddIngredient}
            className="w-full max-w-md rounded-2xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
              <h3 className="font-display text-xl font-extrabold">Tambah Bahan Baku</h3>
              <button type="button" onClick={() => setAddOpen(false)}>
                <X className="h-5 w-5 text-[#5C7265]" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <label className="block font-bold">
                Nama Bahan
                <input
                  required
                  placeholder="Contoh: Puree Stroberi Segar"
                  value={ingName}
                  onChange={(e) => setIngName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-bold">
                  Satuan
                  <select
                    value={ingUnit}
                    onChange={(e) => setIngUnit(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                  >
                    <option value="gram">gram</option>
                    <option value="ml">ml</option>
                    <option value="pcs">pcs</option>
                  </select>
                </label>
                <label className="block font-bold">
                  Harga Satuan (Rp)
                  <input
                    type="number"
                    value={ingCost}
                    onChange={(e) => setIngCost(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-bold">
                  Stok Awal
                  <input
                    type="number"
                    value={ingStock}
                    onChange={(e) => setIngStock(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                  />
                </label>
                <label className="block font-bold">
                  Batas Minimum Alert
                  <input
                    type="number"
                    value={ingMin}
                    onChange={(e) => setIngMin(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                  />
                </label>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2 text-xs font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#EE6C4D] px-5 py-2 text-xs font-bold text-white"
              >
                Simpan Bahan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Movement Modal */}
      {selectedIng && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleRecordMovement}
            className="w-full max-w-md rounded-2xl border-2 border-[#B8DABF] bg-[#FDFCF6] p-6 shadow-2xl"
          >
            <h3 className="font-display text-xl font-extrabold">
              Catat {moveType === "purchase" ? "Pembelian" : moveType === "waste" ? "Bahan Terbuang" : "Stok Opname"}
            </h3>
            <p className="mt-1 text-xs text-[#5C7265]">
              {selectedIng.name} (Sisa saat ini: {selectedIng.current_stock} {selectedIng.unit})
            </p>
            <div className="mt-4 space-y-3 text-xs">
              <label className="block font-bold">
                Jumlah ({selectedIng.unit}) {moveType === "opname_adjustment" && "(gunakan minus jika kurang)"}
                <input
                  required
                  type="number"
                  value={moveQty}
                  onChange={(e) => setMoveQty(Number(e.target.value))}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5 text-base font-bold"
                />
              </label>
              <label className="block font-bold">
                Catatan
                <input
                  type="text"
                  placeholder="Contoh: Invoice supplier #441 / opname akhir shift"
                  value={moveNotes}
                  onChange={(e) => setMoveNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedIng(null)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2 text-xs font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#5D9668] px-5 py-2 text-xs font-bold text-white"
              >
                Simpan Perubahan Stok
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
