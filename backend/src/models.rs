use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MerchantTier {
    Micro,
    SmallMediumLarge,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RoleCode {
    SuperAdmin,
    Owner,
    BranchManager,
    Cashier,
    Kitchen,
    Waiter,
    Display,
    Customer,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum KitchenStation {
    Bar,
    HotKitchen,
    Pastry,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TableStatus {
    Available,
    Occupied,
    Reserved,
    PreorderReady,
    Cleaning,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OrderType {
    DineIn,
    Takeaway,
    BookingPreorder,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OrderStatus {
    Received,
    Preparing,
    Ready,
    Served,
    Cancelled,
    Refunded,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum BookingStatus {
    PendingPayment,
    Confirmed,
    CheckedIn,
    Completed,
    Cancelled,
    Expired,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PaymentMethod {
    Qris,
    Cash,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PaymentStatus {
    Pending,
    Paid,
    Failed,
    Expired,
    Refunded,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PromoType {
    Percent,
    Fixed,
    Bogo,
    Bundle,
    HappyHour,
    Voucher,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct GalleryPhotoItem {
    pub id: String,
    pub src: String,
    pub title: String,
    pub tag: String,
    pub desc: String,
    pub color_theme: String, // "mint" | "butter" | "sky" | "pink"
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LandingPageConfig {
    pub tenant_id: Uuid,
    // 1. Top Promo Bar
    pub promo_bar_enabled: bool,
    pub promo_bar_text: String,
    // 2. Brand & Navbar
    pub brand_name: String,
    pub brand_subtitle: String,
    pub logo_url: String,
    pub navbar_cta_label: String,
    // 3. Hero Section
    pub hero_badge_text: String,
    pub hero_rating_text: String,
    pub hero_title_line1: String,
    pub hero_title_highlight: String,
    pub hero_description: String,
    pub hero_primary_cta_label: String,
    pub hero_secondary_cta_label: String,
    pub hero_image_url: String,
    // 4. Floating Booking Widget
    pub booking_widget_enabled: bool,
    pub booking_widget_title: String,
    pub booking_widget_favorite_note: String,
    pub booking_widget_cta_label: String,
    pub booking_widget_time_slots: Vec<String>,
    // 5. Ambience Gallery Section
    pub gallery_enabled: bool,
    pub gallery_badge: String,
    pub gallery_title: String,
    pub instagram_handle: String,
    pub instagram_url: String,
    pub gallery_items: Vec<GalleryPhotoItem>,
    // 6. Menu Section
    pub menu_section_title: String,
    pub menu_section_subtitle: String,
    pub menu_default_limit: usize,
    // 7. Story / Kilas Section
    pub story_enabled: bool,
    pub story_badge: String,
    pub story_title: String,
    pub story_body: String,
    pub story_image_url: String,
    pub story_image_caption: String,
    // 8. Branches & Footer
    pub branches_section_enabled: bool,
    pub footer_copyright: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ReceiptConfig {
    pub tenant_id: Uuid,
    pub paper_width_mm: u16, // 58 or 80
    pub show_logo: bool,
    pub logo_url: String,
    pub store_name: String,
    pub branch_subtitle: String,
    pub address_line1: String,
    pub address_line2: String,
    pub phone: String,
    pub show_cashier_name: bool,
    pub show_table_info: bool,
    pub show_item_notes: bool,
    pub show_tax_breakdown: bool,
    pub show_kitchen_status: bool,
    pub show_wifi_info: bool,
    pub wifi_name: String,
    pub wifi_password: String,
    pub footer_line1: String,
    pub footer_line2: String,
    #[serde(default = "default_true")]
    pub silent_print_enabled: bool,
    #[serde(default)]
    pub printer_name: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CafeEvent {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Option<Uuid>,
    pub title: String,
    pub category: String, // "Live Music" | "Nobar Bola" | "Workshop" | "Komunitas" | "Promo Spesial"
    pub event_date: String,
    pub event_time: String,
    pub location_area: String,
    pub performer_or_host: String,
    pub description: String,
    pub poster_url: String,
    pub ticket_label: String,
    pub is_featured: bool,
    pub is_published: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FacilityPackage {
    pub name: String,
    pub duration_or_note: String,
    pub price: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CafeFacility {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Option<Uuid>,
    pub name: String,
    pub category: String, // "Karaoke" | "Billiard" | "Meeting Room" | "VIP Room" | "Gaming / PS5" | "Coworking" | custom
    pub tagline: String,
    pub description: String,
    pub base_price: i64,
    pub pricing_unit: String, // "per jam" | "per 2 jam" | "per sesi" | "gratis"
    pub capacity_label: String,
    pub operating_hours: String,
    pub location_area: String,
    #[serde(default)]
    pub highlights: Vec<String>,
    #[serde(default)]
    pub packages: Vec<FacilityPackage>,
    pub image_url: String,
    #[serde(default = "default_true")]
    pub is_bookable: bool,
    #[serde(default = "default_true")]
    pub show_in_menu: bool,
    #[serde(default)]
    pub linked_menu_id: Option<Uuid>,
    #[serde(default = "default_true")]
    pub is_featured: bool,
    #[serde(default = "default_true")]
    pub is_published: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PaymentGatewaySettings {
    pub tenant_id: Uuid,
    pub provider: String, // "midtrans" | "xendit" | "doku"
    pub merchant_id: String,
    pub api_key_masked: String,
    pub webhook_secret_configured: bool,
    pub environment: String, // "sandbox" | "production"
    pub merchant_tier: MerchantTier,
    pub qris_enabled: bool,
    pub cash_enabled: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DisplayVideoItem {
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub video_url: String,
    pub price_label: String,
    pub badge_text: String,
    #[serde(default = "default_true")]
    pub is_active: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EnabledModules {
    #[serde(default = "default_true")]
    pub hr_payroll: bool,
    #[serde(default = "default_true")]
    pub facilities: bool,
    #[serde(default = "default_true")]
    pub recipes_bom: bool,
    #[serde(default = "default_true")]
    pub events: bool,
    #[serde(default = "default_true")]
    pub display_tv: bool,
    #[serde(default = "default_true")]
    pub online_booking: bool,
}

impl Default for EnabledModules {
    fn default() -> Self {
        Self {
            hr_payroll: true,
            facilities: true,
            recipes_bom: true,
            events: true,
            display_tv: true,
            online_booking: true,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Tenant {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
    pub tagline: String,
    #[serde(default)]
    pub logo_url: String,
    pub primary_color: String,
    pub accent_color: String,
    pub subdomain: String,
    pub merchant_tier: MerchantTier,
    pub plan_code: String,
    #[serde(default = "default_true")]
    pub multi_branch_enabled: bool,
    #[serde(default)]
    pub primary_branch_id: Option<Uuid>,
    #[serde(default = "default_theme_id")]
    pub theme_id: String, // "japandi" | "dark_roastery" | "warm_terracotta" | "vibrant_matcha" | "heritage_bistro"
    #[serde(default = "default_display_seconds")]
    pub display_slide_seconds: u16,
    #[serde(default = "default_display_per_page")]
    pub display_items_per_page: u8,
    #[serde(default = "default_display_mode")]
    pub display_mode: String, // "menu_only" | "video_and_menu" | "video_fullscreen"
    #[serde(default = "default_true")]
    pub display_video_muted: bool,
    #[serde(default)]
    pub display_videos: Vec<DisplayVideoItem>,
    #[serde(default)]
    pub enabled_modules: EnabledModules,
    pub is_active: bool,
}

fn default_true() -> bool {
    true
}

fn default_theme_id() -> String {
    "vibrant_matcha".to_string()
}

fn default_display_seconds() -> u16 {
    6
}

fn default_display_per_page() -> u8 {
    6
}

fn default_display_mode() -> String {
    "menu_only".to_string()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Branch {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub slug: String,
    pub name: String,
    pub city: String,
    pub address: String,
    pub phone: String,
    pub opening_hours: String,
    pub pbjt_rate_bps: i32,
    pub service_charge_bps: i32,
    #[serde(default = "default_customer_payer")]
    pub pbjt_borne_by: String, // "customer" | "cafe"
    #[serde(default = "default_customer_payer")]
    pub service_borne_by: String, // "customer" | "cafe"
    pub late_policy_minutes: i32,
    pub dp_refund_policy: String,
    #[serde(default = "default_booking_fee_amount")]
    pub booking_fee_amount: i64,
    #[serde(default = "default_booking_fee_mode")]
    pub booking_fee_mode: String, // "deposit" (cuts bill) | "table_fee" (separate table reservation fee)
    pub is_open: bool,
    pub active_cashier_name: Option<String>,
}

fn default_customer_payer() -> String {
    "customer".to_string()
}

fn default_booking_fee_amount() -> i64 {
    50_000
}

fn default_booking_fee_mode() -> String {
    "deposit".to_string()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct User {
    pub id: Uuid,
    pub tenant_id: Option<Uuid>,
    pub branch_id: Option<Uuid>,
    pub role: RoleCode,
    pub full_name: String,
    pub email: String,
    #[serde(skip_serializing)]
    pub password: String,
    #[serde(skip_serializing)]
    pub cashier_pin: Option<String>,
    pub totp_enabled: bool,
    #[serde(default = "default_true")]
    pub is_active: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct NetworkSecurityConfig {
    pub tenant_id: Uuid,
    /// When true, POS & KDS routes only accept requests from local cafe LAN/localhost or allowed_staff_ips
    pub local_only_pos_kds: bool,
    /// Optional: also restrict /dashboard & /admin routes to local LAN/allowed_staff_ips
    pub block_dashboard_from_public: bool,
    /// Extra allowed static IPs or prefixes (e.g. "100.64." for Tailscale VPN or static office IP)
    pub allowed_staff_ips: Vec<String>,
    /// When true, POS & KDS require a paired Authorized Cafe Device token (works even on Cloud + Dynamic ISP IP!)
    #[serde(default)]
    pub device_lock_enabled: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AuthorizedDevice {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Option<Uuid>,
    pub name: String,
    pub scope: String, // "pos" | "kds" | "both"
    #[serde(skip_serializing)]
    pub token_hash: String,
    pub device_fingerprint: String,
    pub is_active: bool,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
    pub last_seen_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DevicePairingCode {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Option<Uuid>,
    pub code: String,
    pub device_name: String,
    pub scope: String, // "pos" | "kds" | "both"
    pub created_by: String,
    pub expires_at: DateTime<Utc>,
    pub used: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CafeTable {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub code: String,
    pub label: String,
    pub floor: String,
    pub capacity: i32,
    pub pos_x: i32,
    pub pos_y: i32,
    #[serde(default = "default_table_width")]
    pub width: i32,
    #[serde(default = "default_table_height")]
    pub height: i32,
    #[serde(default)]
    pub rotation: i32,
    pub shape: String, // "round" | "rect" | "booth" | "long" | "gazebo"
    pub status: TableStatus,
    pub qr_token: String,
}

fn default_table_width() -> i32 {
    112
}

fn default_table_height() -> i32 {
    96
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FloorLandmark {
    pub id: Uuid,
    pub branch_id: Uuid,
    pub floor: String,
    pub kind: String, // "bar" | "entrance" | "kitchen" | "garden" | "stage" | "restroom" | "wall"
    pub label: String,
    pub pos_x: i32,
    pub pos_y: i32,
    pub width: i32,
    pub height: i32,
    #[serde(default)]
    pub rotation: i32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TableSession {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub table_id: Uuid,
    pub table_code: String,
    pub table_label: String,
    pub session_pin: String,
    pub guest_count: i32,
    pub status: String, // "active" | "closed"
    #[serde(default)]
    pub booking_id: Option<Uuid>,
    #[serde(default)]
    pub dp_credit: i64,
    pub opened_at: DateTime<Utc>,
    pub closed_at: Option<DateTime<Utc>>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Booking {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub table_id: Uuid,
    pub table_label: String,
    pub booking_code: String,
    pub customer_name: String,
    pub customer_phone: String,
    pub guest_count: i32,
    pub start_time: DateTime<Utc>,
    pub end_time: DateTime<Utc>,
    pub dp_amount: i64,
    #[serde(default = "default_booking_fee_amount")]
    pub booking_fee_amount: i64,
    #[serde(default = "default_booking_fee_mode")]
    pub booking_fee_mode: String, // "deposit" | "table_fee"
    pub dp_paid: bool,
    #[serde(default)]
    pub dp_credit_transferred: bool,
    pub hold_expires_at: Option<DateTime<Utc>>,
    pub status: BookingStatus,
    pub preorder_summary: Option<String>,
    pub notes: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MenuVariant {
    pub id: Uuid,
    pub group_name: String,
    pub option_name: String,
    pub price_delta: i64,
    pub is_default: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RecipeIngredientSpec {
    pub ingredient_id: Uuid,
    pub ingredient_name: String,
    pub quantity: f64,
    pub unit: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MenuItem {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub sku: String,
    pub name: String,
    pub category: String,
    pub station: KitchenStation,
    pub description: String,
    pub base_price: i64,
    pub cost_of_goods: i64,
    pub prep_minutes: i32,
    pub image_url: String,
    pub allergens: Vec<String>,
    pub recipe_steps: Vec<String>,
    pub recipe_specs: Vec<RecipeIngredientSpec>,
    pub variants: Vec<MenuVariant>,
    pub is_best_seller_pinned: bool,
    pub sales_30d: i32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BranchMenuOverride {
    pub branch_id: Uuid,
    pub menu_id: Uuid,
    pub price_override: Option<i64>,
    pub is_available: bool,
    pub stock_portion: Option<i32>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PublicMenuItem {
    pub id: Uuid,
    pub sku: String,
    pub name: String,
    pub category: String,
    pub station: KitchenStation,
    pub description: String,
    pub price: i64,
    pub prep_minutes: i32,
    pub image_url: String,
    pub allergens: Vec<String>,
    pub recipe_steps: Vec<String>,
    pub recipe_specs: Vec<RecipeIngredientSpec>,
    pub variants: Vec<MenuVariant>,
    pub is_best_seller: bool,
    pub is_available: bool,
    pub stock_portion: Option<i32>,
    pub sales_30d: i32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Ingredient {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub name: String,
    pub unit: String,
    pub current_stock: f64,
    pub min_threshold: f64,
    pub unit_cost: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StockMovement {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub ingredient_id: Uuid,
    pub ingredient_name: String,
    pub movement_type: String,
    pub quantity_delta: f64,
    pub notes: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Promo {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Option<Uuid>,
    pub code: String,
    pub name: String,
    pub promo_type: PromoType,
    pub discount_value: i64,
    pub min_spend: i64,
    pub quota_total: Option<i32>,
    pub quota_used: i32,
    pub stackable: bool,
    pub is_active: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Shift {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub cashier_id: Uuid,
    pub cashier_name: String,
    pub opening_cash: i64,
    pub expected_cash: i64,
    pub actual_cash: Option<i64>,
    pub status: String,
    pub opened_at: DateTime<Utc>,
    pub closed_at: Option<DateTime<Utc>>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OrderItem {
    pub id: Uuid,
    pub menu_id: Uuid,
    pub menu_name: String,
    pub station: KitchenStation,
    pub quantity: i32,
    pub unit_price: i64,
    pub selected_variants: Vec<String>,
    pub allergy_note: Option<String>,
    pub recipe_steps: Vec<String>,
    pub recipe_specs: Vec<RecipeIngredientSpec>,
    pub item_status: OrderStatus,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Order {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub table_session_id: Option<Uuid>,
    pub table_label: Option<String>,
    pub booking_id: Option<Uuid>,
    pub order_number: String,
    pub order_type: OrderType,
    pub status: OrderStatus,
    pub items: Vec<OrderItem>,
    pub subtotal: i64,
    pub discount_amount: i64,
    pub service_charge: i64,
    pub pbjt_tax: i64,
    pub grand_total: i64,
    pub estimated_minutes: i32,
    pub promo_code: Option<String>,
    pub customer_note: Option<String>,
    pub payment_status: PaymentStatus,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Payment {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub order_id: Uuid,
    pub method: PaymentMethod,
    pub provider: String,
    pub external_ref: String,
    pub qris_payload: Option<String>,
    pub amount: i64,
    pub mdr_fee: i64,
    pub status: PaymentStatus,
    #[serde(default)]
    pub settled_order_ids: Vec<Uuid>,
    #[serde(default)]
    pub dp_credit_applied: i64,
    pub paid_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AuditLog {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Option<Uuid>,
    pub actor_name: String,
    pub action: String,
    pub entity_type: String,
    pub entity_id: Option<Uuid>,
    pub details: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "event", content = "data", rename_all = "snake_case")]
pub enum WsEvent {
    OrderCreated {
        order_id: Uuid,
        order_number: String,
        table_label: Option<String>,
        status: OrderStatus,
        grand_total: i64,
    },
    OrderStatusUpdated {
        order_id: Uuid,
        order_number: String,
        status: OrderStatus,
    },
    PaymentPaid {
        order_id: Uuid,
        payment_id: Uuid,
        method: PaymentMethod,
        amount: i64,
    },
    WaiterCalled {
        table_code: String,
        table_label: String,
        message: String,
        timestamp: DateTime<Utc>,
    },
    TableStatusUpdated {
        table_id: Uuid,
        table_code: String,
        status: TableStatus,
    },
    CatalogUpdated {
        kind: String, // "menu" | "event" | "landing" | "branch_settings"
    },
}

// =============================================================================
// OPERATIONAL EXPENSES & HR / EMPLOYEE / GPS-FACE ATTENDANCE / PAYROLL (CMS)
// =============================================================================

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OperationalExpense {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Option<Uuid>,
    pub category: String, // "Listrik & Air" | "Sewa Tempat" | "Belanja Bahan" | "Internet & IT" | "Pemeliharaan" | "Marketing" | "Lainnya"
    pub description: String,
    pub amount: i64,
    pub expense_date: String, // YYYY-MM-DD
    pub payment_source: String, // "Kas Tunai" | "Transfer Bank" | "QRIS / E-Wallet"
    pub recorded_by: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SalaryType {
    Monthly,
    Daily,
    Hourly,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AttendanceSettings {
    pub tenant_id: Uuid,
    pub cafe_latitude: f64,
    pub cafe_longitude: f64,
    pub location_label: String,
    pub max_radius_meters: i32,
    pub require_gps: bool,
    pub strict_radius_block: bool,
    pub require_face_detection: bool,
    pub late_tolerance_minutes: i32,
    pub allow_self_service_portal: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Employee {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub user_id: Option<Uuid>,
    pub employee_code: String, // e.g. "EMP-001"
    pub full_name: String,
    pub position: String, // "Manajer Cabang" | "Head Barista" | "Barista" | "Kasir" | "Koki / Kitchen" | "Server / Waiter" | "Steward"
    pub employment_status: String, // "Tetap" | "Kontrak" | "Part-Time"
    pub phone: String,
    pub bank_name: String,
    pub bank_account: String,
    pub join_date: String, // YYYY-MM-DD
    pub salary_type: SalaryType,
    pub base_salary: i64, // Monthly salary OR Daily wage OR Hourly rate
    pub daily_allowance: i64, // Uang makan + transport per hari hadir
    pub overtime_rate_per_hour: i64,
    pub late_penalty: i64, // Potongan per kejadian terlambat
    pub shift_start: String, // "08:00"
    pub shift_end: String,   // "16:00"
    #[serde(skip_serializing)]
    pub pin_hash: String, // Hashed PIN for self-service attendance & payslip portal
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AttendanceStatus {
    Present,
    Late,
    Permission, // Izin
    Sick,       // Sakit
    Leave,      // Cuti
    Absent,     // Alpha
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AttendanceRecord {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub employee_id: Uuid,
    pub employee_name: String,
    pub employee_code: String,
    pub position: String,
    pub work_date: String, // YYYY-MM-DD (WIB)
    pub status: AttendanceStatus,
    pub clock_in_at: Option<DateTime<Utc>>,
    pub clock_out_at: Option<DateTime<Utc>>,
    pub late_minutes: i32,
    pub work_minutes: i32,
    pub overtime_minutes: i32,
    // GPS & Face Verification Evidence
    pub clock_in_lat: Option<f64>,
    pub clock_in_lng: Option<f64>,
    pub clock_in_distance_m: Option<i32>,
    pub clock_in_photo_url: Option<String>,
    pub clock_out_lat: Option<f64>,
    pub clock_out_lng: Option<f64>,
    pub clock_out_distance_m: Option<i32>,
    pub clock_out_photo_url: Option<String>,
    pub face_verified: bool,
    pub face_confidence: u8,
    pub out_of_radius: bool,
    pub notes: Option<String>,
    pub verified_by: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PayrollStatus {
    Draft,
    Approved,
    Paid,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PayrollItem {
    pub id: Uuid,
    pub payroll_run_id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Uuid,
    pub employee_id: Uuid,
    pub employee_code: String,
    pub employee_name: String,
    pub position: String,
    pub bank_name: String,
    pub bank_account: String,
    pub phone: String,
    pub salary_type: SalaryType,
    pub period_month: String, // YYYY-MM
    pub present_days: i32,
    pub late_count: i32,
    pub absent_days: i32,
    pub total_work_hours: f64,
    pub overtime_hours: f64,
    // Earnings
    pub base_pay: i64,
    pub allowance_pay: i64,
    pub overtime_pay: i64,
    pub bonus_pay: i64,
    // Deductions
    pub late_deduction: i64,
    pub absent_deduction: i64,
    pub cash_advance_deduction: i64, // Kasbon / pinjaman
    pub other_deduction: i64,
    // Totals
    pub gross_pay: i64,
    pub total_deductions: i64,
    pub net_pay: i64, // Take-Home Pay
    pub notes: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PayrollRun {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub branch_id: Option<Uuid>,
    pub period_month: String, // YYYY-MM
    pub period_label: String, // e.g. "Desember 2026"
    pub status: PayrollStatus,
    pub total_employees: usize,
    pub total_gross_pay: i64,
    pub total_deductions: i64,
    pub total_net_pay: i64,
    pub payment_method: String, // "Transfer Bank" | "Tunai"
    pub approved_by: Option<String>,
    pub paid_at: Option<DateTime<Utc>>,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
}
