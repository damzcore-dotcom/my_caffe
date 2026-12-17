"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Printer,
  Save,
  Upload,
  Wifi,
} from "lucide-react";
import { authFetch } from "@/lib/api";
import type { Order, ReceiptConfig } from "@/lib/types";
import { StaffGuard } from "@/components/StaffGuard";
import { DashboardShell } from "@/components/DashboardShell";
import {
  DEFAULT_RECEIPT_CONFIG,
  ThermalReceiptPaper,
} from "@/components/ThermalReceipt";

const SAMPLE_ORDER: Order = {
  id: "sample-order",
  tenant_id: "",
  branch_id: "",
  table_label: "Joglo 03",
  order_number: "PWK-1088",
  order_type: "dine_in",
  status: "received",
  items: [
    {
      id: "i1",
      menu_id: "m1",
      menu_name: "Kopi Susu Warga",
      station: "bar",
      quantity: 2,
      unit_price: 25000,
      selected_variants: ["Ice", "Less Sugar"],
      allergy_note: "Es sedikit",
      recipe_steps: [],
      recipe_specs: [],
      item_status: "received",
    },
    {
      id: "i2",
      menu_id: "m2",
      menu_name: "Sate Maranggi Authentic",
      station: "hot_kitchen",
      quantity: 1,
      unit_price: 65000,
      selected_variants: [],
      allergy_note: "Sambal kecap dipisah",
      recipe_steps: [],
      recipe_specs: [],
      item_status: "received",
    },
  ],
  subtotal: 115000,
  discount_amount: 17250,
  service_charge: 4887,
  pbjt_tax: 10263,
  grand_total: 112900,
  estimated_minutes: 12,
  promo_code: "BOTANI15",
  payment_status: "paid",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export default function AdminReceiptSettingsPage() {
  return (
    <StaffGuard
      allowedRoles={["owner", "branch_manager"]}
      areaName="Pengaturan Tampilan Struk Thermal"
    >
      {(session, logout) => (
        <AdminReceiptSettingsContent session={session} onLogout={logout} />
      )}
    </StaffGuard>
  );
}

function AdminReceiptSettingsContent({
  session,
  onLogout,
}: {
  session: import("@/lib/auth").StoredSession;
  onLogout: () => void;
}) {
  const [cfg, setCfg] = useState<ReceiptConfig>(DEFAULT_RECEIPT_CONFIG);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadConfig = useCallback(async () => {
    try {
      const data = await authFetch<ReceiptConfig>("/admin/receipt-config");
      setCfg(data);
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal memuat pengaturan struk",
      });
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  async function handleSave() {
    setSaving(true);
    setNotice(null);
    try {
      const saved = await authFetch<ReceiptConfig>("/admin/receipt-config", {
        method: "PATCH",
        body: JSON.stringify(cfg),
      });
      setCfg(saved);
      setNotice({
        type: "ok",
        text: `Tampilan struk (${saved.paper_width_mm}mm) berhasil disimpan & langsung berlaku di Kasir POS!`,
      });
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal menyimpan pengaturan struk",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadLogo(file: File) {
    setUploading(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error("Gagal membaca file"));
        r.readAsDataURL(file);
      });
      const res = await authFetch<{ url: string }>("/admin/upload-image", {
        method: "POST",
        body: JSON.stringify({ filename: file.name, data_base64: dataBase64 }),
      });
      setCfg((prev) => ({ ...prev, logo_url: res.url, show_logo: true }));
    } catch {
      // ignore
    } finally {
      setUploading(false);
    }
  }

  return (
    <DashboardShell
      session={session}
      onLogout={onLogout}
      title="Pengaturan Tampilan Struk Thermal"
      subtitle="Sesuaikan ukuran kertas (58mm / 80mm), header toko, logo, info Wi-Fi, rincian pajak, dan pesan footer struk kasir."
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#B8DABF] bg-[#E5F3E7] px-3.5 py-2 text-xs font-bold text-[#1F3A2B] hover:bg-[#D5ECDA]"
          >
            <Printer className="h-3.5 w-3.5 text-[#477A52]" />
            Test Cetak
          </button>
          <button
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EE6C4D] px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#DC5A3B] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Menyimpan..." : "Simpan Struk"}
          </button>
        </div>
      }
    >
      {notice && (
        <div
          className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-bold ${
            notice.type === "ok"
              ? "border-[#B8DABF] bg-[#E5F3E7] text-[#1F3A2B]"
              : "border-[#F3BFC2] bg-[#FCE4E4] text-[#DC2626]"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {notice.type === "ok" && <CheckCircle2 className="h-4 w-4 text-[#2F855A]" />}
            {notice.text}
          </span>
          <button onClick={() => setNotice(null)}>✕</button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT: Settings Form */}
        <div className="space-y-5 lg:col-span-7">
          {/* Paper Width & Logo */}
          <section className="rounded-2xl border-2 border-[#B8DABF] bg-white p-5 space-y-4 text-xs">
            <h2 className="font-display text-lg font-extrabold">
              1. Ukuran Kertas &amp; Header Struk
            </h2>

            <div>
              <p className="mb-1.5 font-bold">Lebar Kertas Printer Thermal</p>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { mm: 58 as const, label: "58 mm (Kecil Standar Kasir)" },
                  { mm: 80 as const, label: "80 mm (Sedang / Resto)" },
                ].map((opt) => (
                  <button
                    key={opt.mm}
                    type="button"
                    onClick={() => setCfg({ ...cfg, paper_width_mm: opt.mm })}
                    className={`rounded-xl border-2 py-2.5 px-3 font-extrabold transition ${
                      cfg.paper_width_mm === opt.mm
                        ? "border-[#5D9668] bg-[#5D9668] text-white"
                        : "border-[#DCE7DD] bg-[#FDFCF6] text-[#1F3A2B]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="font-bold">
                Nama Kafe (Baris Judul Struk)
                <input
                  value={cfg.store_name}
                  onChange={(e) => setCfg({ ...cfg, store_name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Subjudul Cabang
                <input
                  value={cfg.branch_subtitle}
                  onChange={(e) => setCfg({ ...cfg, branch_subtitle: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Alamat Baris 1
                <input
                  value={cfg.address_line1}
                  onChange={(e) => setCfg({ ...cfg, address_line1: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Alamat Baris 2
                <input
                  value={cfg.address_line2}
                  onChange={(e) => setCfg({ ...cfg, address_line2: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
              <label className="sm:col-span-2 font-bold">
                Nomor Telepon / WhatsApp Kafe
                <input
                  value={cfg.phone}
                  onChange={(e) => setCfg({ ...cfg, phone: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
            </div>

            <div className="space-y-2 border-t border-[#DCE7DD] pt-3">
              <label className="inline-flex items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={cfg.show_logo}
                  onChange={(e) => setCfg({ ...cfg, show_logo: e.target.checked })}
                  className="h-4 w-4 accent-[#5D9668]"
                />
                Tampilkan Logo Monokrom di Atas Struk
              </label>
              {cfg.show_logo && (
                <div className="flex flex-wrap gap-2">
                  <input
                    placeholder="URL logo atau upload file"
                    value={cfg.logo_url}
                    onChange={(e) => setCfg({ ...cfg, logo_url: e.target.value })}
                    className="min-w-[180px] flex-1 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#5D9668] px-3.5 py-2 font-bold text-white hover:bg-[#477A52]">
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? "Uploading..." : "Upload Logo"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadLogo(f);
                      }}
                    />
                  </label>
                </div>
              )}
            </div>
          </section>

          {/* Visibility Toggles */}
          <section className="rounded-2xl border-2 border-[#F5DF98] bg-white p-5 space-y-3 text-xs">
            <h2 className="font-display text-lg font-extrabold">
              2. Elemen Informasi di Struk
            </h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {[
                { key: "show_cashier_name", label: "Tampilkan Nama Kasir" },
                { key: "show_table_info", label: "Tampilkan Nomor Meja & Mode" },
                { key: "show_item_notes", label: "Tampilkan Catatan per Menu" },
                { key: "show_tax_breakdown", label: "Tampilkan Rincian Service & PBJT" },
                { key: "show_kitchen_status", label: "Tampilkan Status Terkirim Dapur" },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2.5 font-bold"
                >
                  <input
                    type="checkbox"
                    checked={cfg[item.key as keyof ReceiptConfig] as boolean}
                    onChange={(e) =>
                      setCfg({ ...cfg, [item.key]: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#5D9668]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </section>

          {/* Wi-Fi & Footer */}
          <section className="rounded-2xl border-2 border-[#F3BFC2] bg-white p-5 space-y-3.5 text-xs">
            <h2 className="font-display text-lg font-extrabold">
              3. Info Wi-Fi &amp; Pesan Footer
            </h2>

            <label className="inline-flex items-center gap-2 font-bold">
              <input
                type="checkbox"
                checked={cfg.show_wifi_info}
                onChange={(e) => setCfg({ ...cfg, show_wifi_info: e.target.checked })}
                className="h-4 w-4 accent-[#5D9668]"
              />
              <Wifi className="h-4 w-4 text-[#5D9668]" />
              Cetak Nama &amp; Password Wi-Fi Kafe di Struk
            </label>

            {cfg.show_wifi_info && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="font-bold">
                  Nama Wi-Fi (SSID)
                  <input
                    value={cfg.wifi_name}
                    onChange={(e) => setCfg({ ...cfg, wifi_name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                  />
                </label>
                <label className="font-bold">
                  Password Wi-Fi
                  <input
                    value={cfg.wifi_password}
                    onChange={(e) => setCfg({ ...cfg, wifi_password: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="font-bold">
                Pesan Footer Baris 1
                <input
                  value={cfg.footer_line1}
                  onChange={(e) => setCfg({ ...cfg, footer_line1: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
              <label className="font-bold">
                Pesan Footer Baris 2 (Sosmed / Tagline)
                <input
                  value={cfg.footer_line2}
                  onChange={(e) => setCfg({ ...cfg, footer_line2: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#DCE7DD] bg-[#FDFCF6] px-3 py-2"
                />
              </label>
            </div>
          </section>
        </div>

        {/* RIGHT: Live Thermal Receipt Preview */}
        <aside className="lg:col-span-5">
          <div className="flex flex-col items-center rounded-3xl border-2 border-[#B8DABF] bg-[#E5F3E7]/60 p-6 lg:sticky lg:top-6">
            <span className="mb-3 rounded-full bg-white px-3.5 py-1 text-xs font-extrabold text-[#477A52] shadow-2xs">
              Live Preview Struk ({cfg.paper_width_mm}mm)
            </span>

            <ThermalReceiptPaper
              data={{
                order: SAMPLE_ORDER,
                cashierName: session.user.full_name,
                paymentMethod: "TUNAI",
                cashReceived: 150000,
                changeAmount: 37100,
              }}
              config={cfg}
              printable
            />

            <p className="mt-4 text-center text-[11px] font-medium text-[#5C7265]">
              Perubahan langsung tampil di preview. Klik <strong>Simpan Struk</strong> agar otomatis dipakai seluruh kasir POS.
            </p>
          </div>
        </aside>
      </div>
    </DashboardShell>
  );
}
