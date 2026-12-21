export type KitchenStation = "bar" | "hot_kitchen" | "pastry";
export type TableStatus = "available" | "occupied" | "reserved" | "preorder_ready" | "cleaning";
export type OrderStatus = "received" | "preparing" | "ready" | "served" | "cancelled" | "refunded";
export type PaymentStatus = "pending" | "paid" | "failed" | "expired" | "refunded";
export type BookingStatus = "pending_payment" | "confirmed" | "checked_in" | "completed" | "cancelled" | "expired";

export interface DisplayVideoItem {
  id: string;
  title: string;
  subtitle: string;
  video_url: string;
  price_label: string;
  badge_text: string;
  is_active: boolean;
}

export interface EnabledModules {
  hr_payroll: boolean;
  facilities: boolean;
  recipes_bom: boolean;
  events: boolean;
  display_tv: boolean;
  online_booking: boolean;
}

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  logo_url?: string;
  primary_color: string;
  accent_color: string;
  subdomain: string;
  merchant_tier: "micro" | "small_medium_large";
  plan_code: string;
  multi_branch_enabled?: boolean;
  primary_branch_id?: string | null;
  theme_id?: string;
  display_slide_seconds?: number;
  display_items_per_page?: number;
  display_mode?: "menu_only" | "video_and_menu" | "video_fullscreen";
  display_video_muted?: boolean;
  display_videos?: DisplayVideoItem[];
  enabled_modules?: EnabledModules;
  is_active: boolean;
}

export interface Branch {
  id: string;
  tenant_id: string;
  slug: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  opening_hours: string;
  pbjt_rate_bps: number;
  service_charge_bps: number;
  pbjt_borne_by?: "customer" | "cafe";
  service_borne_by?: "customer" | "cafe";
  late_policy_minutes: number;
  dp_refund_policy: string;
  booking_fee_amount?: number;
  booking_fee_mode?: "deposit" | "table_fee";
  is_open: boolean;
  active_cashier_name?: string | null;
}

export interface MenuVariant {
  id: string;
  group_name: string;
  option_name: string;
  price_delta: number;
  is_default: boolean;
}

export interface RecipeIngredientSpec {
  ingredient_id: string;
  ingredient_name: string;
  quantity: number;
  unit: string;
}

export interface PublicMenuItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  station: KitchenStation;
  description: string;
  price: number;
  prep_minutes: number;
  image_url: string;
  allergens: string[];
  recipe_steps: string[];
  recipe_specs: RecipeIngredientSpec[];
  variants: MenuVariant[];
  is_best_seller: boolean;
  is_available: boolean;
  stock_portion?: number | null;
  sales_30d: number;
}

export interface PublicMenuResponse {
  tenant: Tenant;
  branch: Branch;
  categories: string[];
  items: PublicMenuItem[];
}

export type TableShape = "rect" | "round" | "booth" | "long" | "gazebo";

export interface CafeTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  code: string;
  label: string;
  floor: string;
  capacity: number;
  pos_x: number;
  pos_y: number;
  width?: number;
  height?: number;
  rotation?: number;
  shape: TableShape;
  status: TableStatus;
  qr_token: string;
}

export type LandmarkKind =
  | "bar"
  | "entrance"
  | "kitchen"
  | "garden"
  | "stage"
  | "restroom"
  | "wall";

export interface FloorLandmark {
  id: string;
  branch_id: string;
  floor: string;
  kind: LandmarkKind | string;
  label: string;
  pos_x: number;
  pos_y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface TableLiveSummary {
  table_id: string;
  session_id?: string | null;
  opened_at?: string | null;
  elapsed_minutes: number;
  unpaid_total: number;
  paid_total: number;
  dp_credit: number;
  net_unpaid_total: number;
  all_orders_served: boolean;
  overstay_warning: boolean;
  booking_end_time?: string | null;
}

export interface BranchFloorLayoutResponse {
  branch_id: string;
  floors: string[];
  tables: CafeTable[];
  landmarks: FloorLandmark[];
  live_summaries?: TableLiveSummary[];
}

export interface TableSession {
  id: string;
  tenant_id: string;
  branch_id: string;
  table_id: string;
  table_code: string;
  table_label: string;
  session_pin: string;
  guest_count: number;
  status: "active" | "closed";
  booking_id?: string | null;
  dp_credit?: number;
  opened_at: string;
  closed_at?: string | null;
}

export interface OrderItem {
  id: string;
  menu_id: string;
  menu_name: string;
  station: KitchenStation;
  quantity: number;
  unit_price: number;
  selected_variants: string[];
  allergy_note?: string | null;
  recipe_steps: string[];
  recipe_specs: RecipeIngredientSpec[];
  item_status: OrderStatus;
}

export interface Order {
  id: string;
  tenant_id: string;
  branch_id: string;
  table_session_id?: string | null;
  table_label?: string | null;
  booking_id?: string | null;
  order_number: string;
  order_type: "dine_in" | "takeaway" | "booking_preorder";
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  discount_amount: number;
  service_charge: number;
  pbjt_tax: number;
  grand_total: number;
  estimated_minutes: number;
  promo_code?: string | null;
  customer_note?: string | null;
  payment_status: PaymentStatus;
  created_at: string;
  updated_at: string;
}

export interface PublicTableBootstrapResponse {
  tenant: Tenant;
  branch: Branch;
  table: CafeTable;
  active_session?: TableSession | null;
  orders: Order[];
  unpaid_total: number;
}

export interface TableActiveBillResponse {
  table: CafeTable;
  active_session?: TableSession | null;
  active_booking?: Booking | null;
  orders: Order[];
  unpaid_orders_count: number;
  unpaid_subtotal: number;
  unpaid_discount: number;
  unpaid_service_charge: number;
  unpaid_tax: number;
  unpaid_total: number;
  dp_credit: number;
  pending_booking_dp_credit?: number;
  net_unpaid_total: number;
  paid_total: number;
  elapsed_minutes: number;
  all_orders_served: boolean;
  overstay_warning: boolean;
  booking_end_time?: string | null;
}

export interface SettleTableSessionResponse {
  session_id: string;
  table_id: string;
  table_label: string;
  settled_order_ids: string[];
  combined_order: Order;
  dp_credit_applied: number;
  total_paid: number;
  cash_received: number;
  change_amount: number;
  table_closed: boolean;
  table_status: TableStatus;
  qris_payment?: Payment | null;
}

export interface Booking {
  id: string;
  tenant_id: string;
  branch_id: string;
  table_id: string;
  table_label: string;
  booking_code: string;
  customer_name: string;
  customer_phone: string;
  guest_count: number;
  start_time: string;
  end_time: string;
  dp_amount: number;
  booking_fee_amount?: number;
  booking_fee_mode?: "deposit" | "table_fee";
  dp_paid: boolean;
  hold_expires_at?: string | null;
  status: BookingStatus;
  preorder_summary?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  order_id: string;
  method: "qris" | "cash";
  provider: string;
  external_ref: string;
  qris_payload?: string | null;
  amount: number;
  mdr_fee: number;
  status: PaymentStatus;
  paid_at?: string | null;
  created_at: string;
}

export interface Promo {
  id: string;
  code: string;
  name: string;
  promo_type: string;
  discount_value: number;
  min_spend: number;
  quota_total?: number | null;
  quota_used: number;
  is_active: boolean;
}

export interface Shift {
  id: string;
  branch_id: string;
  cashier_name: string;
  opening_cash: number;
  expected_cash: number;
  actual_cash?: number | null;
  status: "open" | "closed";
  opened_at: string;
}

export interface Ingredient {
  id: string;
  branch_id: string;
  name: string;
  unit: string;
  current_stock: number;
  min_threshold: number;
  unit_cost: number;
}

export interface BranchPerformance {
  branch_id: string;
  branch_slug: string;
  branch_name: string;
  city: string;
  is_open: boolean;
  active_cashier: string;
  revenue_today: number;
  transactions_today: number;
  occupied_tables: number;
  total_tables: number;
  critical_stock_count: number;
}

export interface TopMenuStat {
  menu_id: string;
  name: string;
  category: string;
  sold_30d: number;
  gross_margin_pct: number;
  revenue_estimate: number;
}

export interface AuditLog {
  id: string;
  actor_name: string;
  action: string;
  entity_type: string;
  details: string;
  created_at: string;
}

export interface GalleryPhotoItem {
  id: string;
  src: string;
  title: string;
  tag: string;
  desc: string;
  color_theme: "mint" | "butter" | "sky" | "pink";
}

export interface LandingPageConfig {
  tenant_id: string;
  promo_bar_enabled: boolean;
  promo_bar_text: string;
  brand_name: string;
  brand_subtitle: string;
  logo_url: string;
  navbar_cta_label: string;
  hero_badge_text: string;
  hero_rating_text: string;
  hero_title_line1: string;
  hero_title_highlight: string;
  hero_description: string;
  hero_primary_cta_label: string;
  hero_secondary_cta_label: string;
  hero_image_url: string;
  booking_widget_enabled: boolean;
  booking_widget_title: string;
  booking_widget_favorite_note: string;
  booking_widget_cta_label: string;
  booking_widget_time_slots: string[];
  gallery_enabled: boolean;
  gallery_badge: string;
  gallery_title: string;
  instagram_handle: string;
  instagram_url: string;
  gallery_items: GalleryPhotoItem[];
  menu_section_title: string;
  menu_section_subtitle: string;
  menu_default_limit: number;
  story_enabled: boolean;
  story_badge: string;
  story_title: string;
  story_body: string;
  story_image_url: string;
  story_image_caption: string;
  branches_section_enabled: boolean;
  footer_copyright: string;
}

export interface ReceiptConfig {
  tenant_id: string;
  paper_width_mm: 58 | 80;
  show_logo: boolean;
  logo_url: string;
  store_name: string;
  branch_subtitle: string;
  address_line1: string;
  address_line2: string;
  phone: string;
  show_cashier_name: boolean;
  show_table_info: boolean;
  show_item_notes: boolean;
  show_tax_breakdown: boolean;
  show_kitchen_status: boolean;
  show_wifi_info: boolean;
  wifi_name: string;
  wifi_password: string;
  footer_line1: string;
  footer_line2: string;
  silent_print_enabled?: boolean;
  printer_name?: string;
}

export interface SystemPrinterInfo {
  name: string;
  is_default: boolean;
  is_virtual: boolean;
}

export interface PrinterListResponse {
  default_printer?: string | null;
  printers: SystemPrinterInfo[];
}

export interface PrintReceiptResponse {
  ok: boolean;
  printed_silently: boolean;
  printer_name: string;
  is_virtual_printer: boolean;
  saved_file_path?: string | null;
  message: string;
}

export interface CafeEvent {
  id: string;
  tenant_id: string;
  branch_id?: string | null;
  title: string;
  category: string;
  event_date: string;
  event_time: string;
  location_area: string;
  performer_or_host: string;
  description: string;
  poster_url: string;
  ticket_label: string;
  is_featured: boolean;
  is_published: boolean;
  created_at: string;
}

export interface FacilityPackage {
  name: string;
  duration_or_note: string;
  price: number;
}

export interface CafeFacility {
  id: string;
  tenant_id: string;
  branch_id?: string | null;
  name: string;
  category: string;
  tagline: string;
  description: string;
  base_price: number;
  pricing_unit: string;
  capacity_label: string;
  operating_hours: string;
  location_area: string;
  highlights: string[];
  packages: FacilityPackage[];
  image_url: string;
  is_bookable: boolean;
  show_in_menu: boolean;
  linked_menu_id?: string | null;
  is_featured: boolean;
  is_published: boolean;
  created_at: string;
}

export interface DashboardSummary {
  tenant_name: string;
  plan_code: string;
  total_revenue_today: number;
  total_transactions_today: number;
  active_bookings_today: number;
  critical_stock_alerts: number;
  branch_performances: BranchPerformance[];
  top_menus: TopMenuStat[];
  peak_hours: { hour: string; orders: number }[];
  recent_audit_logs: AuditLog[];
}
