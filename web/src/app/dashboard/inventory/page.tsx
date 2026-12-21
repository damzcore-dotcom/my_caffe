"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  BookOpen,
  ClipboardCheck,
  Edit3,
  LayoutGrid,
  Plus,
  Search,
  Table2,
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

interface IngredientUsageSummary {
  ingredient_id: string;
  used_today: number;
  linked_menu_count: number;
  linked_menu_names: string[];
  stock_value_idr: number;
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
  const [usageSummaries, setUsageSummaries] = useState<IngredientUsageSummary[]>([]);
  const [totalInventoryValue, setTotalInventoryValue] = useState(0);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [movementFilter, setMovementFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [searchQuery, setSearchQuery] = useState("");
  const [stockFilter, setStockFilter] = useState<"all" | "critical" | "safe">("all");
  const [notice, setNotice] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Add Ingredient form
  const [ingName, setIngName] = useState("");
  const [ingUnit, setIngUnit] = useState("gram");
  const [ingStock, setIngStock] = useState(1000);
  const [ingMin, setIngMin] = useState(300);
  const [ingCost, setIngCost] = useState(200);

  // Edit Ingredient cost/threshold modal
  const [editingIng, setEditingIng] = useState<Ingredient | null>(null);
  const [editName, setEditName] = useState("");
  const [editUnit, setEditUnit] = useState("gram");
  const [editMin, setEditMin] = useState(0);
  const [editCost, setEditCost] = useState(0);

  // Quick stock movement modal
  const [selectedIng, setSelectedIng] = useState<Ingredient | null>(null);
  const [moveType, setMoveType] = useState<"purchase" | "waste" | "opname_adjustment">("purchase");
  const [moveQty, setMoveQty] = useState(500);
  const [moveNotes, setMoveNotes] = useState("");

  const loadInventory = useCallback(async () => {
    try {
      const res = await authFetch<{
        ingredients: Ingredient[];
        total_inventory_value_idr?: number;
        usage_summaries?: IngredientUsageSummary[];
        recent_movements: StockMovement[];
      }>(`/branches/${BRANCH_KEMANG_ID}/inventory`);
      setIngredients(res.ingredients);
      setUsageSummaries(res.usage_summaries || []);
      setTotalInventoryValue(res.total_inventory_value_idr || 0);
      setMovements(res.recent_movements);
    } catch {
      // ignore
    }
  }, []);

  const usageMap = useMemo(() => {
    const map = new Map<string, IngredientUsageSummary>();
    for (const u of usageSummaries) {
      map.set(u.ingredient_id, u);
    }
    return map;
  }, [usageSummaries]);

  const filteredIngredients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ingredients.filter((ing) => {
      const low = ing.current_stock <= ing.min_threshold;
      if (stockFilter === "critical" && !low) return false;
      if (stockFilter === "safe" && low) return false;
      if (q && !ing.name.toLowerCase().includes(q) && !ing.unit.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [ingredients, searchQuery, stockFilter]);

  const filteredStockValue = useMemo(() => {
    return filteredIngredients.reduce((acc, ing) => {
      const u = usageMap.get(ing.id);
      return acc + (u ? u.stock_value_idr : Math.round(ing.current_stock * ing.unit_cost));
    }, 0);
  }, [filteredIngredients, usageMap]);

  const filteredMovements = useMemo(() => {
    if (movementFilter === "all") return movements;
    return movements.filter((m) => m.movement_type === movementFilter);
  }, [movements, movementFilter]);

  function openEditIngredient(ing: Ingredient) {
    setEditingIng(ing);
    setEditName(ing.name);
    setEditUnit(ing.unit);
    setEditMin(ing.min_threshold);
    setEditCost(ing.unit_cost);
  }

  async function handleUpdateIngredient(e: React.FormEvent) {
    e.preventDefault();
    if (!editingIng) return;
    try {
      await authFetch(`/branches/${BRANCH_KEMANG_ID}/ingredients/${editingIng.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName,
          unit: editUnit,
          min_threshold: Number(editMin),
          unit_cost: Number(editCost),
        }),
      });
      setNotice(
        `Bahan "${editName}" diperbarui (modal ${formatRp(Number(editCost))}/${editUnit}) — HPP semua menu terkait otomatis dihitung ulang!`
      );
      setEditingIng(null);
      await loadInventory();
    } catch {
      // ignore
    }
  }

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
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Link
            href="/dashboard/recipes"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2 text-xs font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#477A52]" />
            Atur Resep &amp; HPP
          </Link>
          <button
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#5D9668] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#477A52]"
          >
            <Plus className="h-4 w-4" />
            Tambah Bahan Baku
          </button>
        </div>
      }
    >
      {notice && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-4 py-3 text-xs font-semibold text-[#1F3A2B]">
          <span>{notice}</span>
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

      {/* Top Inventory KPI Strip */}
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#DCE7DD] bg-white p-4">
          <p className="text-xs font-medium text-[#5C7265]">
            Total Valuasi Stok Gudang
          </p>
          <p className="font-display tabular-nums mt-1.5 text-xl font-bold text-[#1F3A2B]">
            {formatRp(totalInventoryValue)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#5C7265]">
            {ingredients.length} bahan baku aktif terlacak
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE7DD] bg-white p-4">
          <p className="text-xs font-medium text-[#5C7265]">
            Bahan Stok Kritis
          </p>
          <p className="font-display tabular-nums mt-1.5 text-xl font-bold text-[#DC2626]">
            {ingredients.filter((i) => i.current_stock <= i.min_threshold).length} Bahan
          </p>
          <p className="mt-0.5 text-[11px] text-[#5C7265]">
            Segera lakukan restok pembelian
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE7DD] bg-white p-4">
          <p className="text-xs font-medium text-[#5C7265]">
            Pemotongan Otomatis Resep
          </p>
          <p className="font-display tabular-nums mt-1.5 text-xl font-bold text-[#1F3A2B]">
            {movements.filter((m) => m.movement_type === "sale_deduction").length} Transaksi
          </p>
          <p className="mt-0.5 text-[11px] text-[#5C7265]">
            Tercatat real-time dari penjualan POS &amp; QR
          </p>
        </div>
      </div>

      {/* Search, Filter & View Mode Toolbar */}
      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-[#DCE7DD] bg-white p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C7265]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama bahan atau satuan..."
              className="w-full rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] py-2 pl-8 pr-3 text-xs text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] p-0.5 text-xs font-semibold">
            {[
              { id: "all", label: `Semua (${ingredients.length})` },
              {
                id: "critical",
                label: `Kritis (${ingredients.filter((i) => i.current_stock <= i.min_threshold).length})`,
              },
              {
                id: "safe",
                label: `Aman (${ingredients.filter((i) => i.current_stock > i.min_threshold).length})`,
              },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStockFilter(f.id as "all" | "critical" | "safe")}
                className={`rounded-md px-2.5 py-1.5 transition-colors ${
                  stockFilter === f.id
                    ? "bg-[#5D9668] text-white"
                    : "text-[#5C7265] hover:text-[#1F3A2B]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="hidden items-center gap-1 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] p-0.5 text-xs font-semibold md:inline-flex">
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
              viewMode === "table"
                ? "bg-[#5D9668] text-white"
                : "text-[#5C7265] hover:text-[#1F3A2B]"
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            Tabel
          </button>
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
              viewMode === "cards"
                ? "bg-[#5D9668] text-white"
                : "text-[#5C7265] hover:text-[#1F3A2B]"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Kartu
          </button>
        </div>
      </div>

      <div className={viewMode === "table" ? "space-y-6" : "grid gap-6 lg:grid-cols-12"}>
        {/* INGREDIENT LIST: Executive Table (Desktop when viewMode==='table') + Cards (Mobile or viewMode==='cards') */}
        <section className={viewMode === "table" ? "space-y-3" : "space-y-3 lg:col-span-7"}>
          {/* Desktop Full-Width Table View */}
          {viewMode === "table" && (
            <div className="hidden overflow-hidden rounded-2xl border border-[#DCE7DD] bg-white md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE7DD] bg-[#FDFCF6] text-[11px] font-semibold text-[#5C7265]">
                      <th className="px-4 py-3 font-semibold">Bahan Baku</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 text-right font-semibold">Sisa / Batas Min</th>
                      <th className="px-4 py-3 text-right font-semibold">Terpakai Hari Ini</th>
                      <th className="px-4 py-3 text-right font-semibold">Harga Modal</th>
                      <th className="px-4 py-3 text-right font-semibold">Nilai Stok</th>
                      <th className="px-4 py-3 text-right font-semibold">Aksi Cepat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE7DD]/70">
                    {filteredIngredients.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#5C7265]">
                          Tidak ada bahan baku yang cocok dengan pencarian atau filter.
                        </td>
                      </tr>
                    ) : (
                      filteredIngredients.map((ing) => {
                        const low = ing.current_stock <= ing.min_threshold;
                        const usage = usageMap.get(ing.id);
                        const stockVal = usage
                          ? usage.stock_value_idr
                          : Math.round(ing.current_stock * ing.unit_cost);
                        const ratioPct =
                          ing.min_threshold > 0
                            ? Math.min(100, Math.round((ing.current_stock / (ing.min_threshold * 2)) * 100))
                            : 100;
                        return (
                          <tr
                            key={ing.id}
                            className={`transition-colors hover:bg-[#FDFCF6] ${
                              low ? "bg-[#FCE4E4]/25" : ""
                            }`}
                          >
                            <td className="px-4 py-3">
                              <p className="font-semibold text-[#1F3A2B]">{ing.name}</p>
                              <p className="mt-0.5 text-[11px] text-[#5C7265]">
                                {usage && usage.linked_menu_count > 0 ? (
                                  <span title={usage.linked_menu_names.join(", ")}>
                                    Dipakai {usage.linked_menu_count} menu resep
                                  </span>
                                ) : (
                                  "Belum terhubung ke resep"
                                )}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex items-center gap-1.5 font-semibold ${
                                  low ? "text-[#DC2626]" : "text-[#477A52]"
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    low ? "bg-rose-500" : "bg-emerald-500"
                                  }`}
                                />
                                {low ? "Kritis" : "Aman"}
                              </span>
                            </td>
                            <td className="tabular-nums px-4 py-3 text-right">
                              <p className={`font-bold ${low ? "text-[#DC2626]" : "text-[#1F3A2B]"}`}>
                                {ing.current_stock.toFixed(0)} {ing.unit}
                              </p>
                              <div className="mt-1 flex items-center justify-end gap-2">
                                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#F3F8F4]">
                                  <div
                                    className={`h-full rounded-full ${
                                      low ? "bg-[#DC2626]" : "bg-[#5D9668]"
                                    }`}
                                    style={{ width: `${Math.max(6, ratioPct)}%` }}
                                  />
                                </div>
                                <span className="text-[10px] text-[#5C7265]">
                                  min {ing.min_threshold}
                                </span>
                              </div>
                            </td>
                            <td className="tabular-nums px-4 py-3 text-right">
                              {usage && usage.used_today > 0 ? (
                                <span className="font-semibold text-[#EE6C4D]">
                                  -{usage.used_today.toFixed(0)} {ing.unit}
                                </span>
                              ) : (
                                <span className="text-[#5C7265]">—</span>
                              )}
                            </td>
                            <td className="tabular-nums px-4 py-3 text-right text-[#5C7265]">
                              {formatRp(ing.unit_cost)}/{ing.unit}
                            </td>
                            <td className="tabular-nums px-4 py-3 text-right font-semibold text-[#1F3A2B]">
                              {formatRp(stockVal)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditIngredient(ing)}
                                  title="Edit harga modal & batas minimum"
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-1.5 text-[11px] font-semibold text-[#1F3A2B] transition-colors hover:bg-[#E5F3E7]"
                                >
                                  <Edit3 className="h-3 w-3" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedIng(ing);
                                    setMoveType("purchase");
                                    setMoveQty(500);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#5D9668] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#477A52]"
                                >
                                  <ArrowUpCircle className="h-3 w-3" />
                                  Beli
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedIng(ing);
                                    setMoveType("waste");
                                    setMoveQty(50);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#F3BFC2] bg-[#FCE4E4] px-2.5 py-1.5 text-[11px] font-semibold text-[#DC2626] transition-colors hover:bg-[#DC2626] hover:text-white"
                                >
                                  <ArrowDownCircle className="h-3 w-3" />
                                  Waste
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedIng(ing);
                                    setMoveType("opname_adjustment");
                                    setMoveQty(0);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#F5DF98] bg-[#FEF5D4] px-2.5 py-1.5 text-[11px] font-semibold text-[#92400E] transition-colors hover:brightness-95"
                                >
                                  <ClipboardCheck className="h-3 w-3" />
                                  Opname
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {filteredIngredients.length > 0 && (
                    <tfoot>
                      <tr className="border-t border-[#DCE7DD] bg-[#FDFCF6] text-xs font-semibold text-[#1F3A2B]">
                        <td colSpan={5} className="px-4 py-3 text-right text-[#5C7265]">
                          Total Valuasi ({filteredIngredients.length} bahan ditampilkan)
                        </td>
                        <td className="tabular-nums px-4 py-3 text-right font-bold text-[#1F3A2B]">
                          {formatRp(filteredStockValue)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {/* Card View (Always shown on Mobile < md, or on Desktop when viewMode === 'cards') */}
          <div className={viewMode === "table" ? "space-y-3 md:hidden" : "space-y-3"}>
          {filteredIngredients.length === 0 ? (
            <div className="rounded-2xl border border-[#DCE7DD] bg-white p-8 text-center text-xs text-[#5C7265]">
              Tidak ada bahan baku yang cocok dengan pencarian atau filter.
            </div>
          ) : (
            filteredIngredients.map((ing) => {
            const low = ing.current_stock <= ing.min_threshold;
            const usage = usageMap.get(ing.id);
            return (
              <div
                key={ing.id}
                className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
                  low
                    ? "border-[#F3BFC2] bg-[#FCE4E4]/35"
                    : "border-[#DCE7DD] bg-white"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-base font-extrabold text-[#1F3A2B]">
                      {ing.name}
                    </h3>
                    {low && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#DC2626] px-2 py-0.5 text-[10px] font-bold text-white">
                        <AlertTriangle className="h-3 w-3" />
                        Stok Kritis
                      </span>
                    )}
                    {usage && usage.linked_menu_count > 0 && (
                      <span
                        title={usage.linked_menu_names.join(", ")}
                        className="rounded-full bg-[#E3F0FB] px-2 py-0.5 text-[10px] font-extrabold text-[#1D4ED8]"
                      >
                        Dipakai {usage.linked_menu_count} Menu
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
                  {usage && (
                    <p className="tabular-nums mt-0.5 text-[11px] font-semibold text-[#5C7265]">
                      Nilai stok: <strong className="text-[#1F3A2B]">{formatRp(usage.stock_value_idr)}</strong>
                      {usage.used_today > 0 && (
                        <>
                          {" "}
                          • Terpotong hari ini:{" "}
                          <strong className="text-[#EE6C4D]">
                            -{usage.used_today.toFixed(0)} {ing.unit}
                          </strong>
                        </>
                      )}
                    </p>
                  )}
                </div>

                <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto">
                  <button
                    onClick={() => openEditIngredient(ing)}
                    title="Edit harga modal & batas minimum"
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 text-xs font-bold text-[#1F3A2B] hover:bg-[#E5F3E7]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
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
          }))}
          </div>
        </section>

        {/* Recent Movements Log (Table on Table-Mode Desktop + Cards on Mobile/Card-Mode) */}
        <section
          className={`rounded-2xl border border-[#DCE7DD] bg-white p-5 ${
            viewMode === "table" ? "" : "lg:col-span-5"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#1F3A2B]">
                Kartu Stok &amp; Tracking Pergerakan
              </h2>
              <p className="mt-0.5 text-xs text-[#5C7265]">
                Otomatis mencatat pemotongan resep POS/QR, pembelian, waste, opname &amp; retur void
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "all", label: "Semua" },
                { id: "sale_deduction", label: "Potong Resep" },
                { id: "purchase", label: "Pembelian" },
                { id: "waste", label: "Waste" },
                { id: "opname_adjustment", label: "Opname" },
                { id: "void_restoration", label: "Retur Void" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMovementFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    movementFilter === tab.id
                      ? "bg-[#5D9668] text-white"
                      : "border border-[#DCE7DD] bg-[#FDFCF6] text-[#5C7265] hover:bg-[#E5F3E7] hover:text-[#1F3A2B]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {viewMode === "table" ? (
            <>
              {/* Desktop Movements Table */}
              <div className="mt-4 hidden overflow-x-auto sm:block">
                {filteredMovements.length === 0 ? (
                  <p className="rounded-xl bg-[#FDFCF6] p-6 text-center text-xs text-[#5C7265]">
                    Belum ada pergerakan stok pada filter ini.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE7DD] text-[11px] font-semibold text-[#5C7265]">
                        <th className="pb-2.5 pr-3 font-semibold">Waktu</th>
                        <th className="pb-2.5 pr-3 font-semibold">Bahan Baku</th>
                        <th className="pb-2.5 pr-3 font-semibold">Jenis</th>
                        <th className="pb-2.5 pr-3 font-semibold">Keterangan</th>
                        <th className="pb-2.5 text-right font-semibold">Perubahan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE7DD]/70">
                      {filteredMovements.map((mv) => {
                        const badgeLabel =
                          mv.movement_type === "sale_deduction"
                            ? "Resep POS/QR"
                            : mv.movement_type === "purchase"
                            ? "Pembelian"
                            : mv.movement_type === "waste"
                            ? "Waste"
                            : mv.movement_type === "void_restoration"
                            ? "Retur Void"
                            : "Opname";
                        return (
                          <tr key={mv.id} className="transition-colors hover:bg-[#FDFCF6]">
                            <td className="tabular-nums whitespace-nowrap py-2.5 pr-3 text-[#5C7265]">
                              {formatTimeWib(mv.created_at)}
                            </td>
                            <td className="py-2.5 pr-3 font-semibold text-[#1F3A2B]">
                              {mv.ingredient_name}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span className="rounded bg-[#E5F3E7] px-2 py-0.5 text-[10px] font-semibold text-[#477A52]">
                                {badgeLabel}
                              </span>
                            </td>
                            <td className="max-w-md truncate py-2.5 pr-3 text-[#5C7265]">
                              {mv.notes || mv.movement_type}
                            </td>
                            <td className="tabular-nums py-2.5 text-right">
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 font-bold ${
                                  mv.quantity_delta >= 0
                                    ? "bg-[#E5F3E7] text-[#2F855A]"
                                    : "bg-[#FCE4E4] text-[#DC2626]"
                                }`}
                              >
                                {mv.quantity_delta >= 0 ? "+" : ""}
                                {mv.quantity_delta.toFixed(0)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Mobile Movements List */}
              <div className="mt-4 max-h-[60vh] space-y-2.5 overflow-y-auto pr-1 sm:hidden">
                {filteredMovements.length === 0 ? (
                  <p className="rounded-xl bg-[#FDFCF6] p-4 text-center text-xs text-[#5C7265]">
                    Belum ada pergerakan stok pada filter ini.
                  </p>
                ) : (
                  filteredMovements.map((mv) => {
                    const badgeLabel =
                      mv.movement_type === "sale_deduction"
                        ? "RESEP POS/QR"
                        : mv.movement_type === "purchase"
                        ? "PEMBELIAN"
                        : mv.movement_type === "waste"
                        ? "WASTE"
                        : mv.movement_type === "void_restoration"
                        ? "RETUR VOID"
                        : "OPNAME";
                    return (
                      <div
                        key={mv.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-bold text-[#1F3A2B]">{mv.ingredient_name}</p>
                            <span className="rounded-md bg-[#E5F3E7] px-1.5 py-0.5 text-[9px] font-extrabold text-[#477A52]">
                              {badgeLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-[#5C7265]">
                            {mv.notes || mv.movement_type} • {formatTimeWib(mv.created_at)}
                          </p>
                        </div>
                        <span
                          className={`tabular-nums shrink-0 rounded-full px-2.5 py-0.5 font-extrabold ${
                            mv.quantity_delta >= 0
                              ? "bg-[#E5F3E7] text-[#2F855A]"
                              : "bg-[#FCE4E4] text-[#DC2626]"
                          }`}
                        >
                          {mv.quantity_delta >= 0 ? "+" : ""}
                          {mv.quantity_delta.toFixed(0)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div className="mt-4 max-h-[60vh] space-y-2.5 overflow-y-auto pr-1">
              {filteredMovements.length === 0 ? (
                <p className="rounded-xl bg-[#FDFCF6] p-4 text-center text-xs text-[#5C7265]">
                  Belum ada pergerakan stok pada filter ini.
                </p>
              ) : (
                filteredMovements.map((mv) => {
                  const badgeLabel =
                    mv.movement_type === "sale_deduction"
                      ? "RESEP POS/QR"
                      : mv.movement_type === "purchase"
                      ? "PEMBELIAN"
                      : mv.movement_type === "waste"
                      ? "WASTE"
                      : mv.movement_type === "void_restoration"
                      ? "RETUR VOID"
                      : "OPNAME";
                  return (
                    <div
                      key={mv.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-bold text-[#1F3A2B]">{mv.ingredient_name}</p>
                          <span className="rounded-md bg-[#E5F3E7] px-1.5 py-0.5 text-[9px] font-extrabold text-[#477A52]">
                            {badgeLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-[#5C7265]">
                          {mv.notes || mv.movement_type} • {formatTimeWib(mv.created_at)}
                        </p>
                      </div>
                      <span
                        className={`tabular-nums shrink-0 rounded-full px-2.5 py-0.5 font-extrabold ${
                          mv.quantity_delta >= 0
                            ? "bg-[#E5F3E7] text-[#2F855A]"
                            : "bg-[#FCE4E4] text-[#DC2626]"
                        }`}
                      >
                        {mv.quantity_delta >= 0 ? "+" : ""}
                        {mv.quantity_delta.toFixed(0)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      </div>

      {/* Add Ingredient Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAddIngredient}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-5 shadow-2xl sm:p-6"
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                className="rounded-lg bg-[#5D9668] px-5 py-2 text-xs font-semibold text-white hover:bg-[#477A52]"
              >
                Simpan Bahan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Ingredient Modal (auto-recalculates HPP of linked menus) */}
      {editingIng && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleUpdateIngredient}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
              <h3 className="font-display text-lg font-extrabold">Edit Bahan &amp; Harga Modal</h3>
              <button type="button" onClick={() => setEditingIng(null)}>
                <X className="h-5 w-5 text-[#5C7265]" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <label className="block font-bold">
                Nama Bahan
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block font-bold">
                  Satuan
                  <select
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                  >
                    <option value="gram">gram</option>
                    <option value="ml">ml</option>
                    <option value="pcs">pcs</option>
                    <option value="slice">slice</option>
                    <option value="sachet">sachet</option>
                  </select>
                </label>
                <label className="block font-bold">
                  Harga Modal per Satuan (Rp)
                  <input
                    type="number"
                    min={0}
                    required
                    value={editCost}
                    onChange={(e) => setEditCost(Number(e.target.value))}
                    className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                  />
                </label>
              </div>
              <label className="block font-bold">
                Batas Minimum Alert ({editUnit})
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  required
                  value={editMin}
                  onChange={(e) => setEditMin(Number(e.target.value))}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-3 py-2.5"
                />
              </label>
              <p className="rounded-xl bg-[#FEF5D4] p-2.5 text-[11px] font-semibold text-[#92400E]">
                Saat harga modal bahan diperbarui, HPP seluruh menu yang memakai bahan ini di Resep BOM otomatis dihitung ulang!
              </p>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingIng(null)}
                className="rounded-xl border border-[#DCE7DD] bg-white px-4 py-2 text-xs font-bold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#5D9668] px-5 py-2 text-xs font-bold text-white"
              >
                Simpan &amp; Update HPP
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
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-5 shadow-2xl sm:p-6"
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
