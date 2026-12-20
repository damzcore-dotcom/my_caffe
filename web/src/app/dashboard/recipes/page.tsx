"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChefHat,
  Package,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { authFetch, BRANCH_KEMANG_ID, formatRp } from "@/lib/api";
import type { Ingredient, KitchenStation, RecipeIngredientSpec } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";

interface AdminMenuRecipeView {
  id: string;
  sku: string;
  name: string;
  category: string;
  station: KitchenStation;
  description: string;
  base_price: number;
  effective_price: number;
  cost_of_goods: number;
  bom_hpp: number;
  bom_max_portions?: number | null;
  gross_margin_pct: number;
  prep_minutes: number;
  image_url: string;
  recipe_steps: string[];
  recipe_specs: RecipeIngredientSpec[];
  is_available: boolean;
  stock_portion?: number | null;
  sales_30d: number;
}

interface DraftSpecRow {
  key: string;
  ingredient_id: string;
  quantity: string;
}

export default function AdminRecipesPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Resep & HPP (BOM)"
    >
      {(session, logout) => (
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-[#FDFCF6] text-xs font-bold text-[#5C7265]">
              Memuat editor resep &amp; HPP...
            </div>
          }
        >
          <AdminRecipesContent session={session} onLogout={logout} />
        </Suspense>
      )}
    </StaffGuard>
  );
}

function AdminRecipesContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const searchParams = useSearchParams();
  const initialMenuParam = searchParams.get("menu");

  const [menus, setMenus] = useState<AdminMenuRecipeView[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Filters & active menu
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("Semua");
  const [recipeFilter, setRecipeFilter] = useState<"all" | "with" | "without">("all");
  const [selectedMenuId, setSelectedMenuId] = useState<string>("");

  // Recipe Draft State
  const [draftSpecs, setDraftSpecs] = useState<DraftSpecRow[]>([]);
  const [draftSteps, setDraftSteps] = useState<string[]>([]);
  const [autoSyncCogs, setAutoSyncCogs] = useState<boolean>(true);

  // Quick-add Ingredient Modal
  const [addIngOpen, setAddIngOpen] = useState(false);
  const [newIngName, setNewIngName] = useState("");
  const [newIngUnit, setNewIngUnit] = useState("gram");
  const [newIngStock, setNewIngStock] = useState("1000");
  const [newIngMin, setNewIngMin] = useState("250");
  const [newIngCost, setNewIngCost] = useState("150");
  const [creatingIng, setCreatingIng] = useState(false);

  // Floating Toast
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const loadData = useCallback(async () => {
    try {
      const [menuList, invRes] = await Promise.all([
        authFetch<AdminMenuRecipeView[]>(
          `/admin/menus?branch_id=${BRANCH_KEMANG_ID}`
        ),
        authFetch<{ ingredients: Ingredient[] }>(
          `/branches/${BRANCH_KEMANG_ID}/inventory`
        ),
      ]);
      setMenus(menuList);
      setIngredients(invRes.ingredients);

      setSelectedMenuId((prev) => {
        if (prev && menuList.some((m) => m.id === prev)) return prev;
        if (initialMenuParam && menuList.some((m) => m.id === initialMenuParam)) {
          return initialMenuParam;
        }
        return menuList[0]?.id || "";
      });
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat data menu & bahan baku",
      });
    } finally {
      setLoading(false);
    }
  }, [initialMenuParam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedMenu = useMemo(
    () => menus.find((m) => m.id === selectedMenuId) || null,
    [menus, selectedMenuId]
  );

  // Sync draft editor whenever selected menu changes
  useEffect(() => {
    if (!selectedMenu) return;
    setDraftSpecs(
      selectedMenu.recipe_specs.map((s, idx) => ({
        key: `${s.ingredient_id}-${idx}`,
        ingredient_id: s.ingredient_id,
        quantity: String(s.quantity),
      }))
    );
    setDraftSteps(
      selectedMenu.recipe_steps.length > 0
        ? [...selectedMenu.recipe_steps]
        : [""]
    );
    setAutoSyncCogs(true);
  }, [selectedMenu]);

  const ingredientMap = useMemo(() => {
    const map = new Map<string, Ingredient>();
    for (const ing of ingredients) {
      map.set(ing.id, ing);
    }
    return map;
  }, [ingredients]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    menus.forEach((m) => set.add(m.category));
    return ["Semua", ...Array.from(set)];
  }, [menus]);

  const filteredMenus = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menus.filter((m) => {
      if (categoryFilter !== "Semua" && m.category !== categoryFilter) return false;
      if (recipeFilter === "with" && m.recipe_specs.length === 0) return false;
      if (recipeFilter === "without" && m.recipe_specs.length > 0) return false;
      if (q) {
        return (
          m.name.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          m.sku.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [menus, categoryFilter, recipeFilter, search]);

  // Global KPI stats
  const kpi = useMemo(() => {
    const withRecipe = menus.filter((m) => m.recipe_specs.length > 0);
    const avgMargin =
      menus.length > 0
        ? menus.reduce((acc, m) => acc + m.gross_margin_pct, 0) / menus.length
        : 0;
    const criticalMenus = menus.filter(
      (m) =>
        m.recipe_specs.length > 0 &&
        typeof m.bom_max_portions === "number" &&
        m.bom_max_portions <= 5
    ).length;
    return {
      totalMenus: menus.length,
      withRecipeCount: withRecipe.length,
      avgMargin: Math.round(avgMargin * 10) / 10,
      criticalMenus,
      totalIngredients: ingredients.length,
    };
  }, [menus, ingredients]);

  // Live Draft HPP & Max Portion Calculation
  const liveCalc = useMemo(() => {
    let totalHpp = 0;
    let minPortions: number | null = null;
    let validRows = 0;

    for (const row of draftSpecs) {
      const ing = ingredientMap.get(row.ingredient_id);
      const qty = parseFloat(row.quantity);
      if (!ing || !Number.isFinite(qty) || qty <= 0) continue;
      validRows += 1;
      totalHpp += ing.unit_cost * qty;
      const possible = Math.floor(ing.current_stock / qty);
      minPortions = minPortions === null ? possible : Math.min(minPortions, possible);
    }

    const roundedHpp = Math.round(totalHpp);
    const sellPrice = selectedMenu?.effective_price || 0;
    const activeHpp = validRows > 0 ? roundedHpp : selectedMenu?.cost_of_goods || 0;
    const profitPerPortion = sellPrice - activeHpp;
    const marginPct =
      sellPrice > 0 ? Math.round((profitPerPortion / sellPrice) * 1000) / 10 : 0;

    return {
      validRows,
      roundedHpp,
      activeHpp,
      sellPrice,
      profitPerPortion,
      marginPct,
      minPortions,
    };
  }, [draftSpecs, ingredientMap, selectedMenu]);

  function addSpecRow() {
    const unused = ingredients.find(
      (ing) => !draftSpecs.some((r) => r.ingredient_id === ing.id)
    );
    const fallbackId = unused?.id || ingredients[0]?.id || "";
    setDraftSpecs((prev) => [
      ...prev,
      {
        key: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ingredient_id: fallbackId,
        quantity: "10",
      },
    ]);
  }

  function updateSpecRow(key: string, patch: Partial<DraftSpecRow>) {
    setDraftSpecs((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch } : r))
    );
  }

  function removeSpecRow(key: string) {
    setDraftSpecs((prev) => prev.filter((r) => r.key !== key));
  }

  async function handleSaveRecipe(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMenu) return;

    const cleanSpecs = draftSpecs
      .map((r) => ({
        ingredient_id: r.ingredient_id,
        quantity: parseFloat(r.quantity),
      }))
      .filter((r) => r.ingredient_id && Number.isFinite(r.quantity) && r.quantity > 0);

    const cleanSteps = draftSteps.map((s) => s.trim()).filter(Boolean);

    setSaving(true);
    try {
      await authFetch(`/admin/menus/${selectedMenu.id}/recipe`, {
        method: "PUT",
        body: JSON.stringify({
          recipe_specs: cleanSpecs,
          recipe_steps: cleanSteps.length > 0 ? cleanSteps : undefined,
          auto_sync_cogs: autoSyncCogs,
        }),
      });
      setNotice({
        type: "ok",
        text: `Resep "${selectedMenu.name}" tersimpan (${cleanSpecs.length} bahan, HPP ${formatRp(
          cleanSpecs.length > 0 ? liveCalc.roundedHpp : selectedMenu.cost_of_goods
        )}) — otomatis potong stok & sinkron ke KDS!`,
      });
      await loadData();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menyimpan resep menu",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickCreateIngredient(e: React.FormEvent) {
    e.preventDefault();
    if (!newIngName.trim()) return;
    setCreatingIng(true);
    try {
      const created = await authFetch<Ingredient>(
        `/branches/${BRANCH_KEMANG_ID}/ingredients`,
        {
          method: "POST",
          body: JSON.stringify({
            name: newIngName.trim(),
            unit: newIngUnit,
            current_stock: Number(newIngStock) || 0,
            min_threshold: Number(newIngMin) || 0,
            unit_cost: Number(newIngCost) || 0,
          }),
        }
      );
      setIngredients((prev) => [...prev, created]);
      setDraftSpecs((prev) => [
        ...prev,
        {
          key: `new-${created.id}-${Date.now()}`,
          ingredient_id: created.id,
          quantity: "10",
        },
      ]);
      setNewIngName("");
      setAddIngOpen(false);
      setNotice({
        type: "ok",
        text: `Bahan baku "${created.name}" ditambahkan ke stok & langsung dimasukkan ke resep!`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal membuat bahan baku baru",
      });
    } finally {
      setCreatingIng(false);
    }
  }

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Resep Menu, Takaran Bahan (BOM) & HPP"
      subtitle="Atur komposisi bahan baku tiap menu agar stok terpotong otomatis saat terjual, HPP & margin profit terhitung akurat, serta tampil di panduan dapur KDS."
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/inventory"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2 text-xs font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]"
          >
            <Package className="h-3.5 w-3.5 text-[#477A52]" />
            Kelola Stok Bahan
          </Link>
          <button
            type="button"
            onClick={() => setAddIngOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#DC5A3B]"
          >
            <Plus className="h-3.5 w-3.5" />
            Bahan Baku Baru
          </button>
        </div>
      }
    >
      {/* Floating Confirmation Toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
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
            <p className="text-[10px] uppercase tracking-wider text-[#FEF5D4]">
              {notice.type === "ok" ? "Tersimpan" : "Gagal"}
            </p>
            <p className="mt-0.5 leading-snug text-white">{notice.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-lg p-1 text-white/80 hover:bg-white/15"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Top 4 KPI Summary Cards */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border-2 border-[#B8DABF] bg-white p-4 shadow-2xs">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#5C7265]">
            Menu Terhubung Resep
          </p>
          <p className="font-display tabular-nums mt-1 text-2xl font-extrabold text-[#1F3A2B]">
            {kpi.withRecipeCount}{" "}
            <span className="text-sm font-bold text-[#5C7265]">/ {kpi.totalMenus}</span>
          </p>
          <p className="mt-1 text-[11px] text-[#5D9668] font-semibold">
            Otomatis potong bahan saat transaksi
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#F5DF98] bg-white p-4 shadow-2xs">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#5C7265]">
            Rata-Rata Margin Kotor
          </p>
          <p className="font-display tabular-nums mt-1 text-2xl font-extrabold text-[#1F3A2B]">
            {kpi.avgMargin}%
          </p>
          <p className="mt-1 text-[11px] text-[#92400E] font-semibold">
            Target sehat kafe: 60% – 75%
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#F3BFC2] bg-white p-4 shadow-2xs">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#5C7265]">
            Menu Bahan Kritis (≤5 Porsi)
          </p>
          <p className="font-display tabular-nums mt-1 text-2xl font-extrabold text-[#DC2626]">
            {kpi.criticalMenus}
          </p>
          <p className="mt-1 text-[11px] text-[#5C7265] font-semibold">
            Otomatis HABIS jika bahan = 0
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#B7D5F0] bg-white p-4 shadow-2xs">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#5C7265]">
            Bahan Baku Terlacak
          </p>
          <p className="font-display tabular-nums mt-1 text-2xl font-extrabold text-[#1D4ED8]">
            {kpi.totalIngredients} Item
          </p>
          <p className="mt-1 text-[11px] text-[#5C7265] font-semibold">
            Harga modal/satuan sinkron HPP
          </p>
        </div>
      </div>

      {/* Main Split Workspace: Left Menu Picker | Right BOM Recipe & HPP Editor */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* LEFT: Menu List */}
        <section className="flex flex-col rounded-2xl border-2 border-[#DCE7DD] bg-white p-4 shadow-2xs lg:col-span-5">
          <div className="space-y-2.5 border-b border-[#DCE7DD] pb-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5D9668]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari menu (kopi, matcha, maranggi)..."
                className="w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] py-2 pl-9 pr-3 text-xs font-semibold text-[#1F3A2B] focus:border-[#5D9668] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 text-[11px] font-bold text-[#1F3A2B]"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                value={recipeFilter}
                onChange={(e) =>
                  setRecipeFilter(e.target.value as "all" | "with" | "without")
                }
                className="rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-2.5 py-2 text-[11px] font-bold text-[#1F3A2B]"
              >
                <option value="all">Semua Status Resep</option>
                <option value="with">Sudah Ada Resep</option>
                <option value="without">Belum Ada Resep</option>
              </select>
            </div>
          </div>

          <div className="mt-3 max-h-[65vh] space-y-2 overflow-y-auto pr-1">
            {loading ? (
              <p className="py-8 text-center text-xs text-[#5C7265]">
                Memuat daftar menu...
              </p>
            ) : filteredMenus.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#5C7265]">
                Tidak ada menu yang cocok dengan filter.
              </p>
            ) : (
              filteredMenus.map((m) => {
                const active = m.id === selectedMenuId;
                const hasRecipe = m.recipe_specs.length > 0;
                const lowBom =
                  hasRecipe &&
                  typeof m.bom_max_portions === "number" &&
                  m.bom_max_portions <= 5;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMenuId(m.id)}
                    className={`flex w-full items-center gap-3 rounded-2xl border-2 p-2.5 text-left transition ${
                      active
                        ? "border-[#5D9668] bg-[#E5F3E7]/80 shadow-xs"
                        : "border-[#DCE7DD] bg-[#FDFCF6] hover:border-[#B8DABF]"
                    }`}
                  >
                    <img
                      src={m.image_url}
                      alt={m.name}
                      className="h-12 w-12 shrink-0 rounded-xl border border-[#DCE7DD] object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-xs font-extrabold text-[#1F3A2B]">
                          {m.name}
                        </p>
                        <span className="tabular-nums shrink-0 text-[11px] font-extrabold text-[#EE6C4D]">
                          {formatRp(m.effective_price)}
                        </span>
                      </div>
                      <p className="text-[10px] font-semibold text-[#5C7265]">
                        {m.category} • HPP {formatRp(m.bom_hpp > 0 ? m.bom_hpp : m.cost_of_goods)}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {hasRecipe ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#5D9668] px-2 py-0.5 text-[9px] font-extrabold text-white">
                            ✓ {m.recipe_specs.length} Bahan • Margin {m.gross_margin_pct}%
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#FEF5D4] px-2 py-0.5 text-[9px] font-extrabold text-[#92400E]">
                            Belum ada resep
                          </span>
                        )}
                        {hasRecipe && typeof m.bom_max_portions === "number" && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold ${
                              lowBom
                                ? "bg-[#FCE4E4] text-[#DC2626]"
                                : "bg-[#E3F0FB] text-[#1D4ED8]"
                            }`}
                          >
                            Cukup {m.bom_max_portions} porsi
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT: BOM Recipe & HPP Editor */}
        <section className="lg:col-span-7">
          {!selectedMenu ? (
            <div className="flex h-full min-h-[360px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#DCE7DD] bg-white p-8 text-center">
              <BookOpen className="h-10 w-10 text-[#5D9668]" />
              <p className="font-display mt-3 text-base font-extrabold">
                Pilih Menu di Sebelah Kiri
              </p>
              <p className="mt-1 text-xs text-[#5C7265]">
                Atur takaran bahan baku (gram/ml/pcs), lihat kalkulasi HPP otomatis, dan simpan SOP dapur.
              </p>
            </div>
          ) : (
            <form
              onSubmit={handleSaveRecipe}
              className="space-y-5 rounded-2xl border-2 border-[#B8DABF] bg-white p-5 shadow-2xs"
            >
              {/* Selected Menu Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE7DD] pb-4">
                <div className="flex items-center gap-3">
                  <img
                    src={selectedMenu.image_url}
                    alt={selectedMenu.name}
                    className="h-14 w-14 rounded-2xl border-2 border-[#B8DABF] object-cover shadow-2xs"
                  />
                  <div>
                    <span className="rounded-full bg-[#E5F3E7] px-2.5 py-0.5 text-[10px] font-extrabold text-[#2F855A]">
                      {selectedMenu.category} • {selectedMenu.sku}
                    </span>
                    <h2 className="font-display mt-1 text-lg font-extrabold text-[#1F3A2B]">
                      {selectedMenu.name}
                    </h2>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-bold uppercase text-[#5C7265]">
                    Harga Jual Aktif
                  </p>
                  <p className="font-display tabular-nums text-xl font-extrabold text-[#EE6C4D]">
                    {formatRp(selectedMenu.effective_price)}
                  </p>
                </div>
              </div>

              {/* Live HPP & Margin Calculator Card */}
              <div className="grid gap-2.5 rounded-2xl border-2 border-[#F5DF98] bg-[#FEF5D4]/60 p-4 sm:grid-cols-4">
                <div>
                  <p className="flex items-center gap-1 text-[10px] font-extrabold uppercase text-[#92400E]">
                    <Calculator className="h-3 w-3" />
                    Modal Resep (HPP)
                  </p>
                  <p className="font-display tabular-nums mt-1 text-lg font-extrabold text-[#1F3A2B]">
                    {formatRp(liveCalc.activeHpp)}
                  </p>
                  <p className="text-[10px] text-[#5C7265]">
                    {liveCalc.validRows > 0
                      ? `Dari ${liveCalc.validRows} bahan baku`
                      : "HPP manual (belum ada BOM)"}
                  </p>
                </div>

                <div>
                  <p className="flex items-center gap-1 text-[10px] font-extrabold uppercase text-[#92400E]">
                    <TrendingUp className="h-3 w-3" />
                    Laba Kotor / Porsi
                  </p>
                  <p className="font-display tabular-nums mt-1 text-lg font-extrabold text-[#2F855A]">
                    {formatRp(liveCalc.profitPerPortion)}
                  </p>
                  <p className="text-[10px] text-[#5C7265]">Harga jual − HPP</p>
                </div>

                <div>
                  <p className="text-[10px] font-extrabold uppercase text-[#92400E]">
                    Margin Profit
                  </p>
                  <p
                    className={`font-display tabular-nums mt-1 text-lg font-extrabold ${
                      liveCalc.marginPct >= 60
                        ? "text-[#2F855A]"
                        : liveCalc.marginPct >= 40
                        ? "text-[#B45309]"
                        : "text-[#DC2626]"
                    }`}
                  >
                    {liveCalc.marginPct}%
                  </p>
                  <p className="text-[10px] text-[#5C7265]">
                    {liveCalc.marginPct >= 60
                      ? "Margin sangat sehat"
                      : liveCalc.marginPct >= 40
                      ? "Margin cukup"
                      : "Margin tipis! Cek harga"}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] font-extrabold uppercase text-[#92400E]">
                    Kapasitas Stok Live
                  </p>
                  <p
                    className={`font-display tabular-nums mt-1 text-lg font-extrabold ${
                      liveCalc.minPortions !== null && liveCalc.minPortions <= 5
                        ? "text-[#DC2626]"
                        : "text-[#1D4ED8]"
                    }`}
                  >
                    {liveCalc.minPortions !== null
                      ? `${liveCalc.minPortions} Porsi`
                      : "Manual"}
                  </p>
                  <p className="text-[10px] text-[#5C7265]">
                    Dihitung dari bahan terendah
                  </p>
                </div>
              </div>

              {/* BOM Ingredients Editor */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-extrabold text-[#1F3A2B]">
                      Komposisi Bahan Baku per 1 Porsi (Auto-Potong Stok)
                    </h3>
                    <p className="text-[11px] text-[#5C7265]">
                      Setiap 1 porsi terjual di POS/QR, semua bahan di bawah otomatis terpotong dari Inventory.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addSpecRow}
                    disabled={ingredients.length === 0}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#5D9668] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#477A52] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Bahan
                  </button>
                </div>

                {draftSpecs.length === 0 ? (
                  <div className="mt-3 rounded-2xl border-2 border-dashed border-[#DCE7DD] bg-[#FDFCF6] p-5 text-center text-xs text-[#5C7265]">
                    Belum ada bahan baku yang dihubungkan. Klik{" "}
                    <strong className="text-[#1F3A2B]">+ Tambah Bahan</strong> untuk mulai
                    memotong stok bahan secara otomatis setiap menu ini terjual.
                  </div>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {draftSpecs.map((row) => {
                      const ing = ingredientMap.get(row.ingredient_id);
                      const qtyNum = parseFloat(row.quantity) || 0;
                      const rowCost = ing ? Math.round(ing.unit_cost * qtyNum) : 0;
                      const rowMaxPortions =
                        ing && qtyNum > 0 ? Math.floor(ing.current_stock / qtyNum) : null;
                      return (
                        <div
                          key={row.key}
                          className="rounded-2xl border border-[#DCE7DD] bg-[#FDFCF6] p-3"
                        >
                          <div className="grid items-center gap-2 sm:grid-cols-12">
                            <div className="sm:col-span-6">
                              <label className="block text-[10px] font-bold text-[#5C7265]">
                                Bahan Baku
                                <select
                                  value={row.ingredient_id}
                                  onChange={(e) =>
                                    updateSpecRow(row.key, {
                                      ingredient_id: e.target.value,
                                    })
                                  }
                                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-2.5 py-2 text-xs font-bold text-[#1F3A2B]"
                                >
                                  {ingredients.map((opt) => (
                                    <option key={opt.id} value={opt.id}>
                                      {opt.name} (stok: {opt.current_stock} {opt.unit} •{" "}
                                      {formatRp(opt.unit_cost)}/{opt.unit})
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>

                            <div className="sm:col-span-3">
                              <label className="block text-[10px] font-bold text-[#5C7265]">
                                Takaran ({ing?.unit || "unit"})
                                <input
                                  type="number"
                                  step="0.1"
                                  min="0.1"
                                  required
                                  value={row.quantity}
                                  onChange={(e) =>
                                    updateSpecRow(row.key, { quantity: e.target.value })
                                  }
                                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-white px-2.5 py-2 text-xs font-extrabold text-[#1F3A2B]"
                                />
                              </label>
                            </div>

                            <div className="flex items-end justify-between gap-2 sm:col-span-3">
                              <div className="min-w-0">
                                <p className="text-[10px] font-bold text-[#5C7265]">
                                  Biaya Bahan
                                </p>
                                <p className="tabular-nums text-xs font-extrabold text-[#1F3A2B]">
                                  {formatRp(rowCost)}
                                </p>
                                {rowMaxPortions !== null && (
                                  <p
                                    className={`text-[10px] font-bold ${
                                      rowMaxPortions <= 5
                                        ? "text-[#DC2626]"
                                        : "text-[#5D9668]"
                                    }`}
                                  >
                                    Cukup {rowMaxPortions}×
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => removeSpecRow(row.key)}
                                aria-label="Hapus bahan"
                                className="rounded-xl bg-[#FCE4E4] p-2 text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <label className="mt-3 flex items-center gap-2 text-xs font-bold text-[#1F3A2B]">
                  <input
                    type="checkbox"
                    checked={autoSyncCogs}
                    onChange={(e) => setAutoSyncCogs(e.target.checked)}
                    className="h-4 w-4 accent-[#5D9668]"
                  />
                  Otomatis perbarui HPP (Cost of Goods) menu dari total biaya bahan resep di atas
                </label>
              </div>

              {/* Kitchen KDS Standard Recipe Steps */}
              <div className="border-t border-[#DCE7DD] pt-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ChefHat className="h-4 w-4 text-[#5D9668]" />
                    <div>
                      <h3 className="font-display text-sm font-extrabold text-[#1F3A2B]">
                        Panduan Langkah Racikan (Tampil di Layar Dapur KDS)
                      </h3>
                      <p className="text-[11px] text-[#5C7265]">
                        Membantu barista &amp; koki menjaga konsistensi rasa dan takaran.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraftSteps((prev) => [...prev, ""])}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#B8DABF] bg-[#E5F3E7] px-2.5 py-1.5 text-[11px] font-extrabold text-[#1F3A2B] hover:bg-[#D5ECDA]"
                  >
                    <Plus className="h-3 w-3" />
                    Langkah
                  </button>
                </div>

                <div className="mt-2.5 space-y-2">
                  {draftSteps.map((step, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E5F3E7] text-[10px] font-extrabold text-[#477A52]">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={step}
                        onChange={(e) =>
                          setDraftSteps((prev) =>
                            prev.map((s, i) => (i === idx ? e.target.value : s))
                          )
                        }
                        placeholder="Contoh: Pull double espresso 36ml, tuang susu dingin 140ml, beri es kristal..."
                        className="flex-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 text-xs font-medium text-[#1F3A2B]"
                      />
                      {draftSteps.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftSteps((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="rounded-lg p-1.5 text-[#5C7265] hover:bg-[#FCE4E4] hover:text-[#DC2626]"
                          aria-label="Hapus langkah"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Save Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE7DD] pt-4">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5C7265]">
                  <Sparkles className="h-3.5 w-3.5 text-[#EE6C4D]" />
                  Perubahan langsung berlaku real-time di POS, QR Meja, Stok &amp; KDS.
                </p>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#EE6C4D] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#DC5A3B] disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {saving ? "Menyimpan Resep..." : "Simpan Resep & HPP"}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>

      {/* Quick Create Ingredient Modal */}
      {addIngOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F3A2B]/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleQuickCreateIngredient}
            className="w-full max-w-md space-y-3.5 rounded-3xl border-2 border-[#B8DABF] bg-white p-6 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#DCE7DD] pb-3">
              <h3 className="font-display text-base font-extrabold text-[#1F3A2B]">
                Tambah Bahan Baku Baru ke Stok
              </h3>
              <button
                type="button"
                onClick={() => setAddIngOpen(false)}
                className="rounded-lg p-1 text-[#5C7265] hover:bg-[#E5F3E7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block font-bold">
              Nama Bahan Baku *
              <input
                required
                value={newIngName}
                onChange={(e) => setNewIngName(e.target.value)}
                placeholder="Mis. Sirup Gula Aren / Susu Oat Barista / Daging Sapi Maranggi"
                className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="font-bold">
                Satuan Takaran
                <select
                  value={newIngUnit}
                  onChange={(e) => setNewIngUnit(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2 font-bold"
                >
                  <option value="gram">gram</option>
                  <option value="ml">ml</option>
                  <option value="pcs">pcs</option>
                  <option value="slice">slice</option>
                  <option value="sachet">sachet</option>
                </select>
              </label>
              <label className="font-bold">
                Harga Modal per Satuan (Rp)
                <input
                  type="number"
                  min={0}
                  required
                  value={newIngCost}
                  onChange={(e) => setNewIngCost(e.target.value)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="font-bold">
                Stok Awal Saat Ini
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  required
                  value={newIngStock}
                  onChange={(e) => setNewIngStock(e.target.value)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Batas Stok Kritis (Warning)
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  required
                  value={newIngMin}
                  onChange={(e) => setNewIngMin(e.target.value)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={creatingIng}
              className="w-full rounded-xl bg-[#5D9668] py-2.5 text-xs font-extrabold text-white hover:bg-[#477A52] disabled:opacity-50"
            >
              {creatingIng ? "Menyimpan..." : "Simpan Bahan & Tambahkan ke Resep"}
            </button>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
