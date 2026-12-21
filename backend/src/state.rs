use std::collections::HashMap;
use std::sync::Arc;

use chrono::{DateTime, Duration, Utc};
use serde::Deserialize;
use sqlx::PgPool;
use tokio::sync::{broadcast, RwLock};
use uuid::Uuid;

use crate::config::Config;
use crate::models::*;
use crate::modules::auth::hash_secret;

// Deterministic UUIDs for demos, frontend deep links, and reproducible tests
pub const TENANT_KOPI_BOTANI: Uuid = Uuid::from_u128(0x11111111_1111_1111_1111_111111111111);
pub const TENANT_SENJA: Uuid = Uuid::from_u128(0x22222222_2222_2222_2222_222222222222);

pub const BRANCH_KEMANG: Uuid = Uuid::from_u128(0x11111111_0001_0001_0001_111111111111);
pub const BRANCH_CANGGU: Uuid = Uuid::from_u128(0x11111111_0002_0002_0002_111111111111);
pub const BRANCH_DAGO: Uuid = Uuid::from_u128(0x11111111_0003_0003_0003_111111111111);
pub const BRANCH_SENJA_MENTENG: Uuid = Uuid::from_u128(0x22222222_0001_0001_0001_222222222222);

const PENDOPO_MENUS_JSON: &str = include_str!("../data/pendopo_menus.json");

#[derive(Deserialize)]
struct RawPendopoMenu {
    sku: String,
    name: String,
    category: String,
    station: KitchenStation,
    price: i64,
    description: String,
    is_best_seller: bool,
    prep_minutes: i32,
    image_url: String,
    #[serde(default)]
    allergens: Vec<String>,
    #[serde(default)]
    white_coffee_addons: bool,
}

#[derive(Clone, Debug)]
pub struct DataStore {
    pub tenants: Vec<Tenant>,
    pub branches: Vec<Branch>,
    pub users: Vec<User>,
    pub tables: Vec<CafeTable>,
    pub floor_landmarks: Vec<FloorLandmark>,
    pub table_sessions: Vec<TableSession>,
    pub bookings: Vec<Booking>,
    pub menus: Vec<MenuItem>,
    pub branch_menu_overrides: Vec<BranchMenuOverride>,
    pub ingredients: Vec<Ingredient>,
    pub stock_movements: Vec<StockMovement>,
    pub promos: Vec<Promo>,
    pub shifts: Vec<Shift>,
    pub orders: Vec<Order>,
    pub payments: Vec<Payment>,
    pub payment_settings: Vec<PaymentGatewaySettings>,
    pub landing_configs: Vec<LandingPageConfig>,
    pub receipt_configs: Vec<ReceiptConfig>,
    pub events: Vec<CafeEvent>,
    pub facilities: Vec<CafeFacility>,
    pub operational_expenses: Vec<OperationalExpense>,
    pub attendance_settings: Vec<AttendanceSettings>,
    pub employees: Vec<Employee>,
    pub attendance_records: Vec<AttendanceRecord>,
    pub payroll_runs: Vec<PayrollRun>,
    pub payroll_items: Vec<PayrollItem>,
    pub network_security: NetworkSecurityConfig,
    pub authorized_devices: Vec<AuthorizedDevice>,
    pub device_pairing_codes: Vec<DevicePairingCode>,
    pub setup_completed: bool,
    pub audit_logs: Vec<AuditLog>,
    pub order_seq: u32,
}

#[derive(Clone)]
pub struct AppState {
    pub config: Config,
    pub store: Arc<RwLock<DataStore>>,
    pub pg_pool: Option<PgPool>,
    pub ws_channels: Arc<RwLock<HashMap<Uuid, broadcast::Sender<WsEvent>>>>,
    pub login_attempts: Arc<RwLock<HashMap<String, Vec<DateTime<Utc>>>>>,
}

impl AppState {
    pub fn new(config: Config, pg_pool: Option<PgPool>) -> Self {
        let mut seeded = DataStore::seeded();
        if config.fresh_install {
            // Brand-new coffee shop install: strip all default demo accounts so NO default passwords exist!
            seeded.users.clear();
            seeded.setup_completed = false;
        }
        Self {
            config,
            store: Arc::new(RwLock::new(seeded)),
            pg_pool,
            ws_channels: Arc::new(RwLock::new(HashMap::new())),
            login_attempts: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub async fn subscribe_branch(&self, branch_id: Uuid) -> broadcast::Receiver<WsEvent> {
        let mut channels = self.ws_channels.write().await;
        let tx = channels
            .entry(branch_id)
            .or_insert_with(|| broadcast::channel(128).0);
        tx.subscribe()
    }

    pub async fn broadcast_branch(&self, branch_id: Uuid, event: WsEvent) {
        let channels = self.ws_channels.read().await;
        if let Some(tx) = channels.get(&branch_id) {
            let _ = tx.send(event);
        }
    }

    pub async fn broadcast_tenant(&self, tenant_id: Uuid, event: WsEvent) {
        let branch_ids: Vec<Uuid> = {
            let store = self.store.read().await;
            store
                .branches
                .iter()
                .filter(|b| b.tenant_id == tenant_id)
                .map(|b| b.id)
                .collect()
        };
        let channels = self.ws_channels.read().await;
        for bid in branch_ids {
            if let Some(tx) = channels.get(&bid) {
                let _ = tx.send(event.clone());
            }
        }
    }
}

impl DataStore {
    pub fn seeded() -> Self {
        let now = Utc::now();

        let tenants = vec![
            Tenant {
                id: TENANT_KOPI_BOTANI,
                slug: "pendopo-coffee".to_string(),
                name: "Pendopo Coffee".to_string(),
                tagline: "#TimelessCoffee • Joglo Terbuka & Taman Hijau Purwakarta".to_string(),
                logo_url: "".to_string(),
                primary_color: "#5D9668".to_string(),
                accent_color: "#EE6C4D".to_string(),
                subdomain: "pendopocoffee".to_string(),
                merchant_tier: MerchantTier::Micro,
                plan_code: "Bisnis".to_string(),
                multi_branch_enabled: true,
                primary_branch_id: Some(BRANCH_KEMANG),
                theme_id: "vibrant_matcha".to_string(),
                display_slide_seconds: 6,
                display_items_per_page: 6,
                display_mode: "menu_only".to_string(),
                display_video_muted: true,
                display_videos: vec![],
                enabled_modules: EnabledModules::default(),
                is_active: true,
            },
            Tenant {
                id: TENANT_SENJA,
                slug: "senja-roastery".to_string(),
                name: "Senja Roastery".to_string(),
                tagline: "Small-Batch Roasters Menteng".to_string(),
                logo_url: "".to_string(),
                primary_color: "#1E293B".to_string(),
                accent_color: "#D97706".to_string(),
                subdomain: "senjaroastery".to_string(),
                merchant_tier: MerchantTier::SmallMediumLarge,
                plan_code: "Pro".to_string(),
                multi_branch_enabled: false,
                primary_branch_id: Some(BRANCH_SENJA_MENTENG),
                theme_id: "dark_roastery".to_string(),
                display_slide_seconds: 6,
                display_items_per_page: 6,
                display_mode: "menu_only".to_string(),
                display_video_muted: true,
                display_videos: vec![],
                enabled_modules: EnabledModules::default(),
                is_active: true,
            },
        ];

        let branches = vec![
            Branch {
                id: BRANCH_KEMANG,
                tenant_id: TENANT_KOPI_BOTANI,
                slug: "purwakarta".to_string(),
                name: "Pendopo Coffee Purwakarta (Sadang)".to_string(),
                city: "Purwakarta, Jawa Barat".to_string(),
                address: "Jl. Veteran / Jl. Raya Sadang No.15 (Kawasan RS Asri), Mulyamekar, Kec. Babakancikao, Purwakarta 41151".to_string(),
                phone: "0264-8304821".to_string(),
                opening_hours: "10:00 - 22:00 WIB (Sabtu s/d 24:00)".to_string(),
                pbjt_rate_bps: 1000,
                service_charge_bps: 500,
                pbjt_borne_by: "customer".to_string(),
                service_borne_by: "customer".to_string(),
                late_policy_minutes: 15,
                dp_refund_policy: "DP dikembalikan 100% jika batal minimal 3 jam sebelum jadwal kedatangan.".to_string(),
                booking_fee_amount: 50_000,
                booking_fee_mode: "deposit".to_string(),
                is_open: true,
                active_cashier_name: Some("Rani Kartika".to_string()),
            },
            Branch {
                id: BRANCH_CANGGU,
                tenant_id: TENANT_KOPI_BOTANI,
                slug: "situ-buleud".to_string(),
                name: "Pendopo Coffee Situ Buleud".to_string(),
                city: "Purwakarta Kota".to_string(),
                address: "Jl. K.K. Singawinata No. 32, Nagri Kidul, Purwakarta".to_string(),
                phone: "0264-8221904".to_string(),
                opening_hours: "09:00 - 22:00 WIB".to_string(),
                pbjt_rate_bps: 1000,
                service_charge_bps: 500,
                pbjt_borne_by: "customer".to_string(),
                service_borne_by: "customer".to_string(),
                late_policy_minutes: 15,
                dp_refund_policy: "DP dikembalikan penuh jika batal minimal 3 jam sebelum jadwal.".to_string(),
                booking_fee_amount: 50_000,
                booking_fee_mode: "deposit".to_string(),
                is_open: true,
                active_cashier_name: Some("Nadia Putri".to_string()),
            },
            Branch {
                id: BRANCH_DAGO,
                tenant_id: TENANT_KOPI_BOTANI,
                slug: "karawang".to_string(),
                name: "Pendopo Coffee Karawang".to_string(),
                city: "Karawang, Jawa Barat".to_string(),
                address: "Jl. Galuh Mas Raya Kav. 18, Telukjambe Timur, Karawang".to_string(),
                phone: "0267-8451200".to_string(),
                opening_hours: "10:00 - 22:00 WIB".to_string(),
                pbjt_rate_bps: 1000,
                service_charge_bps: 500,
                pbjt_borne_by: "customer".to_string(),
                service_borne_by: "customer".to_string(),
                late_policy_minutes: 15,
                dp_refund_policy: "DP dikembalikan penuh jika batal minimal 3 jam sebelum jadwal.".to_string(),
                booking_fee_amount: 50_000,
                booking_fee_mode: "deposit".to_string(),
                is_open: true,
                active_cashier_name: Some("Dika Permana".to_string()),
            },
            Branch {
                id: BRANCH_SENJA_MENTENG,
                tenant_id: TENANT_SENJA,
                slug: "menteng".to_string(),
                name: "Senja Menteng".to_string(),
                city: "Jakarta Pusat".to_string(),
                address: "Jl. Cikini Raya No. 12, Menteng".to_string(),
                phone: "021-3142001".to_string(),
                opening_hours: "08:00 - 21:00".to_string(),
                pbjt_rate_bps: 1000,
                service_charge_bps: 500,
                pbjt_borne_by: "customer".to_string(),
                service_borne_by: "customer".to_string(),
                late_policy_minutes: 15,
                dp_refund_policy: "DP tidak dapat dikembalikan jika batal di bawah 2 jam.".to_string(),
                booking_fee_amount: 50_000,
                booking_fee_mode: "deposit".to_string(),
                is_open: true,
                active_cashier_name: Some("Budi Santoso".to_string()),
            },
        ];

        let owner_id = Uuid::from_u128(0xaaaa0001_0000_0000_0000_000000000001);
        let manager_id = Uuid::from_u128(0xaaaa0002_0000_0000_0000_000000000002);
        let cashier_id = Uuid::from_u128(0xaaaa0003_0000_0000_0000_000000000003);
        let kitchen_id = Uuid::from_u128(0xaaaa0004_0000_0000_0000_000000000004);
        let senja_owner_id = Uuid::from_u128(0xbbbb0001_0000_0000_0000_000000000001);

        let users = vec![
            User {
                id: owner_id,
                tenant_id: Some(TENANT_KOPI_BOTANI),
                branch_id: None,
                role: RoleCode::Owner,
                full_name: "Arif Wicaksono".to_string(),
                email: "owner@kopibotani.id".to_string(),
                password: hash_secret("password123", "seed-owner-pwd"),
                cashier_pin: Some(hash_secret("9999", "seed-owner-pin")),
                totp_enabled: true,
                is_active: true,
            },
            User {
                id: manager_id,
                tenant_id: Some(TENANT_KOPI_BOTANI),
                branch_id: Some(BRANCH_KEMANG),
                role: RoleCode::BranchManager,
                full_name: "Dimas Pratama".to_string(),
                email: "manajer@kopibotani.id".to_string(),
                password: hash_secret("password123", "seed-mgr-pwd"),
                cashier_pin: Some(hash_secret("1122", "seed-mgr-pin")),
                totp_enabled: false,
                is_active: true,
            },
            User {
                id: cashier_id,
                tenant_id: Some(TENANT_KOPI_BOTANI),
                branch_id: Some(BRANCH_KEMANG),
                role: RoleCode::Cashier,
                full_name: "Rani Kartika".to_string(),
                email: "kasir@kopibotani.id".to_string(),
                password: hash_secret("password123", "seed-kasir-pwd"),
                cashier_pin: Some(hash_secret("1234", "seed-kasir-pin")),
                totp_enabled: false,
                is_active: true,
            },
            User {
                id: kitchen_id,
                tenant_id: Some(TENANT_KOPI_BOTANI),
                branch_id: Some(BRANCH_KEMANG),
                role: RoleCode::Kitchen,
                full_name: "Chef Bagas".to_string(),
                email: "dapur@kopibotani.id".to_string(),
                password: hash_secret("password123", "seed-dapur-pwd"),
                cashier_pin: Some(hash_secret("5678", "seed-dapur-pin")),
                totp_enabled: false,
                is_active: true,
            },
            User {
                id: Uuid::from_u128(0xaaaa0005_0000_0000_0000_000000000005),
                tenant_id: Some(TENANT_KOPI_BOTANI),
                branch_id: Some(BRANCH_KEMANG),
                role: RoleCode::Display,
                full_name: "Layar Display TV".to_string(),
                email: "display@kopibotani.id".to_string(),
                password: hash_secret("password123", "seed-display-pwd"),
                cashier_pin: Some(hash_secret("4444", "seed-display-pin")),
                totp_enabled: false,
                is_active: true,
            },
            User {
                id: senja_owner_id,
                tenant_id: Some(TENANT_SENJA),
                branch_id: Some(BRANCH_SENJA_MENTENG),
                role: RoleCode::Owner,
                full_name: "Clara Wijaya".to_string(),
                email: "owner@senjaroastery.id".to_string(),
                password: hash_secret("password123", "seed-senja-pwd"),
                cashier_pin: Some(hash_secret("7777", "seed-senja-pin")),
                totp_enabled: true,
                is_active: true,
            },
        ];

        // Tables for Pendopo Coffee Purwakarta (Area Joglo Utama & Taman Outdoor)
        let t_m01 = Uuid::from_u128(0x33330001_0000_0000_0000_000000000001);
        let t_m02 = Uuid::from_u128(0x33330002_0000_0000_0000_000000000002);
        let t_m03 = Uuid::from_u128(0x33330003_0000_0000_0000_000000000003);
        let t_m04 = Uuid::from_u128(0x33330004_0000_0000_0000_000000000004);
        let t_m05 = Uuid::from_u128(0x33330005_0000_0000_0000_000000000005);
        let t_m06 = Uuid::from_u128(0x33330006_0000_0000_0000_000000000006);
        let t_m12 = Uuid::from_u128(0x33330012_0000_0000_0000_000000000012);
        let t_v01 = Uuid::from_u128(0x33330021_0000_0000_0000_000000000021);
        let t_v02 = Uuid::from_u128(0x33330022_0000_0000_0000_000000000022);
        let t_cg1 = Uuid::from_u128(0x33330101_0000_0000_0000_000000000101);
        let t_dg1 = Uuid::from_u128(0x33330201_0000_0000_0000_000000000201);
        let t_sj1 = Uuid::from_u128(0x44440001_0000_0000_0000_000000000001);

        let tables = vec![
            CafeTable { id: t_m01, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, code: "M01".into(), label: "Joglo 01".into(), floor: "Area Joglo Utama & Indoor".into(), capacity: 2, pos_x: 60, pos_y: 120, width: 100, height: 100, rotation: 0, shape: "round".into(), status: TableStatus::Available, qr_token: "qr-pwk-m01".into() },
            CafeTable { id: t_m02, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, code: "M02".into(), label: "Joglo 02".into(), floor: "Area Joglo Utama & Indoor".into(), capacity: 4, pos_x: 220, pos_y: 120, width: 124, height: 96, rotation: 0, shape: "rect".into(), status: TableStatus::Occupied, qr_token: "qr-pwk-m02".into() },
            CafeTable { id: t_m03, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, code: "M03".into(), label: "Joglo 03".into(), floor: "Area Joglo Utama & Indoor".into(), capacity: 4, pos_x: 400, pos_y: 120, width: 124, height: 96, rotation: 0, shape: "rect".into(), status: TableStatus::Reserved, qr_token: "qr-pwk-m03".into() },
            CafeTable { id: t_m04, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, code: "M04".into(), label: "Taman 04".into(), floor: "Area Joglo Utama & Indoor".into(), capacity: 2, pos_x: 60, pos_y: 280, width: 100, height: 100, rotation: 0, shape: "round".into(), status: TableStatus::PreorderReady, qr_token: "qr-pwk-m04".into() },
            CafeTable { id: t_m05, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, code: "M05".into(), label: "Taman 05".into(), floor: "Area Joglo Utama & Indoor".into(), capacity: 6, pos_x: 220, pos_y: 280, width: 152, height: 104, rotation: 0, shape: "booth".into(), status: TableStatus::Available, qr_token: "qr-pwk-m05".into() },
            CafeTable { id: t_m06, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, code: "M06".into(), label: "Taman 06".into(), floor: "Area Joglo Utama & Indoor".into(), capacity: 4, pos_x: 420, pos_y: 280, width: 124, height: 96, rotation: 0, shape: "rect".into(), status: TableStatus::Available, qr_token: "qr-pwk-m06".into() },
            CafeTable { id: t_m12, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, code: "M12".into(), label: "Meja 12 (Pendopo)".into(), floor: "Area Joglo Utama & Indoor".into(), capacity: 6, pos_x: 620, pos_y: 160, width: 168, height: 112, rotation: 0, shape: "booth".into(), status: TableStatus::Occupied, qr_token: "qr-pwk-m12".into() },
            CafeTable { id: t_v01, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, code: "VIP1".into(), label: "Gazebo Taman A".into(), floor: "Taman Outdoor & Gazebo".into(), capacity: 8, pos_x: 80, pos_y: 140, width: 180, height: 120, rotation: 0, shape: "gazebo".into(), status: TableStatus::Reserved, qr_token: "qr-pwk-vip1".into() },
            CafeTable { id: t_v02, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, code: "VIP2".into(), label: "Gazebo Taman B".into(), floor: "Taman Outdoor & Gazebo".into(), capacity: 10, pos_x: 340, pos_y: 140, width: 196, height: 120, rotation: 0, shape: "gazebo".into(), status: TableStatus::Available, qr_token: "qr-pwk-vip2".into() },
            CafeTable { id: t_cg1, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_CANGGU, code: "SB01".into(), label: "Teras Situ 01".into(), floor: "Area Utama".into(), capacity: 4, pos_x: 120, pos_y: 140, width: 124, height: 96, rotation: 0, shape: "rect".into(), status: TableStatus::Available, qr_token: "qr-stb-01".into() },
            CafeTable { id: t_dg1, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_DAGO, code: "KR01".into(), label: "Galuh Deck 01".into(), floor: "Area Utama".into(), capacity: 4, pos_x: 120, pos_y: 140, width: 124, height: 96, rotation: 0, shape: "rect".into(), status: TableStatus::Available, qr_token: "qr-krw-01".into() },
            CafeTable { id: t_sj1, tenant_id: TENANT_SENJA, branch_id: BRANCH_SENJA_MENTENG, code: "S01".into(), label: "Senja 01".into(), floor: "Main Hall".into(), capacity: 2, pos_x: 120, pos_y: 140, width: 100, height: 100, rotation: 0, shape: "round".into(), status: TableStatus::Available, qr_token: "qr-snj-s01".into() },
        ];

        let floor_landmarks = vec![
            FloorLandmark {
                id: Uuid::from_u128(0x33339001_0000_0000_0000_000000000001),
                branch_id: BRANCH_KEMANG,
                floor: "Area Joglo Utama & Indoor".into(),
                kind: "bar".into(),
                label: "Coffee Bar & Kasir".into(),
                pos_x: 200,
                pos_y: 20,
                width: 340,
                height: 60,
                rotation: 0,
            },
            FloorLandmark {
                id: Uuid::from_u128(0x33339002_0000_0000_0000_000000000002),
                branch_id: BRANCH_KEMANG,
                floor: "Area Joglo Utama & Indoor".into(),
                kind: "kitchen".into(),
                label: "Hot Kitchen & Pastry".into(),
                pos_x: 620,
                pos_y: 20,
                width: 220,
                height: 60,
                rotation: 0,
            },
            FloorLandmark {
                id: Uuid::from_u128(0x33339003_0000_0000_0000_000000000003),
                branch_id: BRANCH_KEMANG,
                floor: "Area Joglo Utama & Indoor".into(),
                kind: "entrance".into(),
                label: "Pintu Masuk Pendopo".into(),
                pos_x: 340,
                pos_y: 440,
                width: 200,
                height: 48,
                rotation: 0,
            },
            FloorLandmark {
                id: Uuid::from_u128(0x33339004_0000_0000_0000_000000000004),
                branch_id: BRANCH_KEMANG,
                floor: "Taman Outdoor & Gazebo".into(),
                kind: "garden".into(),
                label: "Taman Tropis & Kolam".into(),
                pos_x: 620,
                pos_y: 100,
                width: 220,
                height: 220,
                rotation: 0,
            },
            FloorLandmark {
                id: Uuid::from_u128(0x33339005_0000_0000_0000_000000000005),
                branch_id: BRANCH_KEMANG,
                floor: "Taman Outdoor & Gazebo".into(),
                kind: "stage".into(),
                label: "Panggung Live Acoustic".into(),
                pos_x: 160,
                pos_y: 340,
                width: 320,
                height: 80,
                rotation: 0,
            },
        ];

        let session_m12_id = Uuid::from_u128(0x55550012_0000_0000_0000_000000000012);
        let session_m02_id = Uuid::from_u128(0x55550002_0000_0000_0000_000000000002);

        let table_sessions = vec![
            TableSession {
                id: session_m12_id,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                table_id: t_m12,
                table_code: "M12".to_string(),
                table_label: "Meja 12 (Pendopo)".to_string(),
                session_pin: "4821".to_string(),
                guest_count: 3,
                status: "active".to_string(),
                booking_id: None,
                dp_credit: 0,
                opened_at: now - Duration::minutes(24),
                closed_at: None,
            },
            TableSession {
                id: session_m02_id,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                table_id: t_m02,
                table_code: "M02".to_string(),
                table_label: "Joglo 02".to_string(),
                session_pin: "7319".to_string(),
                guest_count: 2,
                status: "active".to_string(),
                booking_id: None,
                dp_credit: 0,
                opened_at: now - Duration::minutes(14),
                closed_at: None,
            },
        ];

        // Ingredients for Pendopo Coffee Purwakarta
        let ing_espresso = Uuid::from_u128(0x66660001_0000_0000_0000_000000000001);
        let ing_freshmilk = Uuid::from_u128(0x66660002_0000_0000_0000_000000000002);
        let ing_aren = Uuid::from_u128(0x66660003_0000_0000_0000_000000000003);
        let ing_matcha = Uuid::from_u128(0x66660004_0000_0000_0000_000000000004);
        let ing_maranggi = Uuid::from_u128(0x66660005_0000_0000_0000_000000000005);
        let ing_butter = Uuid::from_u128(0x66660006_0000_0000_0000_000000000006);

        let ingredients = vec![
            Ingredient { id: ing_espresso, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, name: "Biji Arabika Gayo & House Blend Pendopo".into(), unit: "gram".into(), current_stock: 4200.0, min_threshold: 1500.0, unit_cost: 380 },
            Ingredient { id: ing_freshmilk, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, name: "Fresh Milk & Oat Milk Barista".into(), unit: "ml".into(), current_stock: 2200.0, min_threshold: 3000.0, unit_cost: 28 },
            Ingredient { id: ing_aren, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, name: "Gula Aren & Rempah Signature Pendopo".into(), unit: "ml".into(), current_stock: 2400.0, min_threshold: 1000.0, unit_cost: 55 },
            Ingredient { id: ing_matcha, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, name: "Uji Matcha Powder".into(), unit: "gram".into(), current_stock: 160.0, min_threshold: 250.0, unit_cost: 2400 },
            Ingredient { id: ing_maranggi, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, name: "Daging Sapi Has Dalam (Sate Maranggi)".into(), unit: "gram".into(), current_stock: 3800.0, min_threshold: 1500.0, unit_cost: 190 },
            Ingredient { id: ing_butter, tenant_id: TENANT_KOPI_BOTANI, branch_id: BRANCH_KEMANG, name: "French Cultured Butter (Pastry)".into(), unit: "gram".into(), current_stock: 950.0, min_threshold: 1200.0, unit_cost: 340 },
        ];

        // Load all 109 genuine Pendopo Coffee menu items from pendopo_menus.json
        let raw_menus: Vec<RawPendopoMenu> =
            serde_json::from_str(PENDOPO_MENUS_JSON).expect("Valid pendopo_menus.json");

        let mut menus: Vec<MenuItem> = Vec::with_capacity(raw_menus.len() + 1);
        let mut branch_menu_overrides: Vec<BranchMenuOverride> = Vec::new();

        for (idx, raw) in raw_menus.into_iter().enumerate() {
            let id = Uuid::from_u128(0x77770000_0000_0000_0000_000000000001 + (idx as u128));
            let cogs = (raw.price * 35) / 100;
            let sales_30d = if raw.is_best_seller {
                460 - ((idx as i32) % 90)
            } else {
                180 - ((idx as i32) % 80)
            };

            let mut variants = Vec::new();
            if raw.white_coffee_addons {
                variants.push(MenuVariant { id: Uuid::new_v4(), group_name: "Add On Flavour".into(), option_name: "Caramel".into(), price_delta: 6000, is_default: false });
                variants.push(MenuVariant { id: Uuid::new_v4(), group_name: "Add On Flavour".into(), option_name: "Hazelnut".into(), price_delta: 6000, is_default: false });
                variants.push(MenuVariant { id: Uuid::new_v4(), group_name: "Add On Flavour".into(), option_name: "Vanilla".into(), price_delta: 6000, is_default: false });
                variants.push(MenuVariant { id: Uuid::new_v4(), group_name: "Add On".into(), option_name: "Oat Milk".into(), price_delta: 8000, is_default: false });
                variants.push(MenuVariant { id: Uuid::new_v4(), group_name: "Add On".into(), option_name: "Vanilla Ice Cream".into(), price_delta: 5000, is_default: false });
            } else if raw.station == KitchenStation::Bar {
                variants.push(MenuVariant { id: Uuid::new_v4(), group_name: "Suhu".into(), option_name: "Ice".into(), price_delta: 0, is_default: true });
                variants.push(MenuVariant { id: Uuid::new_v4(), group_name: "Suhu".into(), option_name: "Hot".into(), price_delta: 0, is_default: false });
                variants.push(MenuVariant { id: Uuid::new_v4(), group_name: "Gula".into(), option_name: "Normal Sugar".into(), price_delta: 0, is_default: true });
                variants.push(MenuVariant { id: Uuid::new_v4(), group_name: "Gula".into(), option_name: "Less Sugar".into(), price_delta: 0, is_default: false });
            }

            let (recipe_steps, recipe_specs) = match raw.station {
                KitchenStation::Bar => {
                    if raw.sku == "PND-SIG-01" || raw.sku == "PND-SIG-02" || raw.category == "Coffee" || raw.category == "Barista's Choice" {
                        (
                            vec![
                                "Pull double espresso 36ml (18g House Blend Pendopo)".into(),
                                "Tuang gula/sirup signature & 140ml susu dingin".into(),
                                "Sajikan segera dengan es kristal & garnish".into(),
                            ],
                            vec![
                                RecipeIngredientSpec { ingredient_id: ing_espresso, ingredient_name: "Biji Arabika Gayo & House Blend Pendopo".into(), quantity: 18.0, unit: "gram".into() },
                                RecipeIngredientSpec { ingredient_id: ing_freshmilk, ingredient_name: "Fresh Milk & Oat Milk Barista".into(), quantity: 140.0, unit: "ml".into() },
                            ],
                        )
                    } else if raw.name.to_lowercase().contains("matcha") {
                        (
                            vec![
                                "Whisk 4g Uji Matcha dengan 40ml air 78°C".into(),
                                "Tuang di atas 150ml susu dingin & es batu".into(),
                            ],
                            vec![
                                RecipeIngredientSpec { ingredient_id: ing_matcha, ingredient_name: "Uji Matcha Powder".into(), quantity: 4.0, unit: "gram".into() },
                                RecipeIngredientSpec { ingredient_id: ing_freshmilk, ingredient_name: "Fresh Milk & Oat Milk Barista".into(), quantity: 150.0, unit: "ml".into() },
                            ],
                        )
                    } else {
                        (
                            vec!["Racik sesuai standar bar Pendopo Coffee & sajikan dingin/hangat".into()],
                            vec![],
                        )
                    }
                }
                KitchenStation::Pastry => (
                    vec![
                        "Hangatkan pastry di oven 170°C selama 2.5 menit".into(),
                        "Sajikan di piring keramik putih hangat".into(),
                    ],
                    vec![RecipeIngredientSpec {
                        ingredient_id: ing_butter,
                        ingredient_name: "French Cultured Butter (Pastry)".into(),
                        quantity: 25.0,
                        unit: "gram".into(),
                    }],
                ),
                KitchenStation::HotKitchen => {
                    if raw.sku == "PND-NUS-01" {
                        (
                            vec![
                                "Bakar 5 tusuk daging sapi marinasi Maranggi hingga harum karamel".into(),
                                "Tata nasi hangat, salad segar, dan sambal kecap tomat".into(),
                            ],
                            vec![RecipeIngredientSpec {
                                ingredient_id: ing_maranggi,
                                ingredient_name: "Daging Sapi Has Dalam (Sate Maranggi)".into(),
                                quantity: 150.0,
                                unit: "gram".into(),
                            }],
                        )
                    } else {
                        (
                            vec!["Masak fresh sesuai pesanan, cek catatan alergi, plating hangat".into()],
                            vec![],
                        )
                    }
                }
            };

            menus.push(MenuItem {
                id,
                tenant_id: TENANT_KOPI_BOTANI,
                sku: raw.sku,
                name: raw.name,
                category: raw.category,
                station: raw.station,
                description: raw.description,
                base_price: raw.price,
                cost_of_goods: cogs,
                prep_minutes: raw.prep_minutes,
                image_url: raw.image_url,
                allergens: raw.allergens,
                recipe_steps,
                recipe_specs,
                variants,
                is_best_seller_pinned: raw.is_best_seller,
                sales_30d,
            });

            branch_menu_overrides.push(BranchMenuOverride {
                branch_id: BRANCH_KEMANG,
                menu_id: id,
                price_override: None,
                is_available: true,
                stock_portion: Some(30),
            });
        }

        // Seed Karaoke & Facility rental items into Menu/POS catalog (Category: "Fasilitas & Karaoke")
        let m_karaoke_vip = Uuid::from_u128(0x7777f001_0000_0000_0000_000000000001);
        let m_karaoke_mini = Uuid::from_u128(0x7777f002_0000_0000_0000_000000000002);
        let m_karaoke_pkg3 = Uuid::from_u128(0x7777f003_0000_0000_0000_000000000003);

        let facility_menu_seeds = vec![
            (
                m_karaoke_vip,
                "FAS-KRK-01",
                "VIP Karaoke Room — Pendopo Lounge (1 Jam)",
                "Ruang karaoke VIP kedap suara kapasitas 6–10 orang lengkap dengan Smart TV 65\", 2 Mic Wireless Pro, sound system jernih, dan AC dingin.",
                75000,
                true,
                vec![
                    MenuVariant {
                        id: Uuid::from_u128(0x9999f001_0000_0000_0000_000000000001),
                        group_name: "Durasi Sewa".into(),
                        option_name: "1 Jam (Reguler)".into(),
                        price_delta: 0,
                        is_default: true,
                    },
                    MenuVariant {
                        id: Uuid::from_u128(0x9999f001_0000_0000_0000_000000000002),
                        group_name: "Durasi Sewa".into(),
                        option_name: "2 Jam (Hemat Rp15.000)".into(),
                        price_delta: 60000,
                        is_default: false,
                    },
                    MenuVariant {
                        id: Uuid::from_u128(0x9999f001_0000_0000_0000_000000000003),
                        group_name: "Durasi Sewa".into(),
                        option_name: "3 Jam + Mix Platter".into(),
                        price_delta: 145000,
                        is_default: false,
                    },
                ],
                "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=800&q=80",
            ),
            (
                m_karaoke_mini,
                "FAS-KRK-02",
                "Mini Karaoke Box — Couple & Friends (1 Jam)",
                "Ruang karaoke privat nyaman untuk 2–5 orang dengan koleksi lagu update, 2 mic wireless, dan layanan antar makan-minum langsung ke ruangan.",
                50000,
                false,
                vec![
                    MenuVariant {
                        id: Uuid::from_u128(0x9999f002_0000_0000_0000_000000000001),
                        group_name: "Durasi Sewa".into(),
                        option_name: "1 Jam (Reguler)".into(),
                        price_delta: 0,
                        is_default: true,
                    },
                    MenuVariant {
                        id: Uuid::from_u128(0x9999f002_0000_0000_0000_000000000002),
                        group_name: "Durasi Sewa".into(),
                        option_name: "2 Jam (Hemat Rp10.000)".into(),
                        price_delta: 40000,
                        is_default: false,
                    },
                ],
                "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=800&q=80",
            ),
            (
                m_karaoke_pkg3,
                "FAS-KRK-03",
                "Paket Karaoke Rame-Rame (3 Jam + Snack & Minum)",
                "Sewa VIP Karaoke Room 3 jam penuh sudah termasuk 1 Mix Platter jumbo + 1 Pitcher Ice Tea / 4 Kopi Susu Warga untuk hingga 10 orang.",
                245000,
                true,
                vec![],
                "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=800&q=80",
            ),
        ];

        for (fid, sku, name, desc, price, best, vars, img) in facility_menu_seeds {
            menus.push(MenuItem {
                id: fid,
                tenant_id: TENANT_KOPI_BOTANI,
                sku: sku.into(),
                name: name.into(),
                category: "Fasilitas & Karaoke".into(),
                station: KitchenStation::Bar,
                description: desc.into(),
                base_price: price,
                cost_of_goods: (price * 15) / 100,
                prep_minutes: 5,
                image_url: img.into(),
                allergens: vec![],
                recipe_steps: vec![
                    "Cek kebersihan ruang karaoke, AC, & baterai mic wireless".into(),
                    "Nyalakan Smart TV & sistem audio sebelum tamu masuk".into(),
                    "Catat jam mulai & jam selesai sesi di kasir POS".into(),
                ],
                recipe_specs: vec![],
                variants: vars,
                is_best_seller_pinned: best,
                sales_30d: 145,
            });
            branch_menu_overrides.push(BranchMenuOverride {
                branch_id: BRANCH_KEMANG,
                menu_id: fid,
                price_override: None,
                is_available: true,
                stock_portion: None,
            });
        }

        // Tenant 2 exclusive menu (for multi-tenant isolation test)
        let m_senja = Uuid::from_u128(0x88880001_0000_0000_0000_000000000001);
        menus.push(MenuItem {
            id: m_senja,
            tenant_id: TENANT_SENJA,
            sku: "SNJ-01".into(),
            name: "Senja House Espresso".into(),
            category: "Coffee".into(),
            station: KitchenStation::Bar,
            description: "Signature roast eksklusif milik Tenant Senja Roastery.".into(),
            base_price: 32000,
            cost_of_goods: 9000,
            prep_minutes: 3,
            image_url: "https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&w=600&q=80".into(),
            allergens: vec![],
            recipe_steps: vec!["Pull double espresso".into()],
            recipe_specs: vec![],
            variants: vec![],
            is_best_seller_pinned: true,
            sales_30d: 180,
        });

        let m_kopsu_warga = menus[0].clone();
        let m_matcha_pastry = menus
            .iter()
            .find(|m| m.sku == "PND-PST-01")
            .cloned()
            .unwrap_or_else(|| menus[0].clone());
        let m_maranggi = menus
            .iter()
            .find(|m| m.sku == "PND-NUS-01")
            .cloned()
            .unwrap_or_else(|| menus[0].clone());
        let m_velvet = menus
            .iter()
            .find(|m| m.sku == "PND-SIG-03")
            .cloned()
            .unwrap_or_else(|| menus[0].clone());

        let promos = vec![
            Promo {
                id: Uuid::from_u128(0x99990001_0000_0000_0000_000000000001),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: None,
                code: "BOTANI15".into(),
                name: "Diskon 15% QR Order Pendopo".into(),
                promo_type: PromoType::Percent,
                discount_value: 15,
                min_spend: 50000,
                quota_total: Some(500),
                quota_used: 128,
                stackable: false,
                is_active: true,
            },
            Promo {
                id: Uuid::from_u128(0x99990002_0000_0000_0000_000000000002),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                code: "PENDOPO20K".into(),
                name: "Happy Hour Sore Purwakarta Rp20.000".into(),
                promo_type: PromoType::Fixed,
                discount_value: 20000,
                min_spend: 100000,
                quota_total: Some(150),
                quota_used: 41,
                stackable: false,
                is_active: true,
            },
        ];

        let shifts = vec![Shift {
            id: Uuid::from_u128(0xaaaa1001_0000_0000_0000_000000000001),
            tenant_id: TENANT_KOPI_BOTANI,
            branch_id: BRANCH_KEMANG,
            cashier_id,
            cashier_name: "Rani Kartika".into(),
            opening_cash: 1500000,
            expected_cash: 2845000,
            actual_cash: None,
            status: "open".into(),
            opened_at: now - Duration::hours(4),
            closed_at: None,
        }];

        let bookings = vec![
            Booking {
                id: Uuid::from_u128(0xbbbb1001_0000_0000_0000_000000000001),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                table_id: t_m03,
                table_label: "Joglo 03".into(),
                booking_code: "BK-PWK-2041".into(),
                customer_name: "Siti Rahmawati".into(),
                customer_phone: "0812-8899-1122".into(),
                guest_count: 4,
                start_time: now + Duration::minutes(45),
                end_time: now + Duration::minutes(165),
                dp_amount: 100000,
                booking_fee_amount: 100000,
                booking_fee_mode: "deposit".into(),
                dp_paid: true,
                dp_credit_transferred: false,
                hold_expires_at: None,
                status: BookingStatus::Confirmed,
                preorder_summary: Some("2x Kopi Susu Warga, 1x Sate Maranggi Authentic".into()),
                notes: Some("Minta kursi dekat taman lampu gantung".into()),
                created_at: now - Duration::hours(3),
            },
            Booking {
                id: Uuid::from_u128(0xbbbb1002_0000_0000_0000_000000000002),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                table_id: t_m04,
                table_label: "Taman 04".into(),
                booking_code: "BK-PWK-2042".into(),
                customer_name: "Hendrawan Kusuma".into(),
                customer_phone: "0811-7722-3344".into(),
                guest_count: 2,
                start_time: now + Duration::minutes(10),
                end_time: now + Duration::minutes(130),
                dp_amount: 150000,
                booking_fee_amount: 150000,
                booking_fee_mode: "deposit".into(),
                dp_paid: true,
                dp_credit_transferred: true,
                hold_expires_at: None,
                status: BookingStatus::CheckedIn,
                preorder_summary: Some("1x Buntut Goreng Sambal Matah, 2x Velvet Cream Latte".into()),
                notes: Some("Sambal dipisah".into()),
                created_at: now - Duration::hours(5),
            },
            Booking {
                id: Uuid::from_u128(0xbbbb1003_0000_0000_0000_000000000003),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                table_id: t_v01,
                table_label: "Gazebo Taman A".into(),
                booking_code: "BK-PWK-2043".into(),
                customer_name: "Komunitas WFC Purwakarta".into(),
                customer_phone: "0813-4455-6677".into(),
                guest_count: 8,
                start_time: now + Duration::hours(2),
                end_time: now + Duration::hours(4),
                dp_amount: 300000,
                booking_fee_amount: 300000,
                booking_fee_mode: "deposit".into(),
                dp_paid: true,
                dp_credit_transferred: false,
                hold_expires_at: None,
                status: BookingStatus::Confirmed,
                preorder_summary: Some("4x Kopi Susu Happy-Happy, 2x Matcha Cheese Pistachio".into()),
                notes: Some("Butuh colokan listrik untuk laptop".into()),
                created_at: now - Duration::hours(12),
            },
        ];

        let order_1_id = Uuid::from_u128(0xcccc1001_0000_0000_0000_000000000001);
        let order_2_id = Uuid::from_u128(0xcccc1002_0000_0000_0000_000000000002);
        let order_3_id = Uuid::from_u128(0xcccc1003_0000_0000_0000_000000000003);

        let orders = vec![
            Order {
                id: order_1_id,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                table_session_id: Some(session_m12_id),
                table_label: Some("Meja 12 (Pendopo)".into()),
                booking_id: None,
                order_number: "PWK-1041".into(),
                order_type: OrderType::DineIn,
                status: OrderStatus::Preparing,
                items: vec![
                    OrderItem {
                        id: Uuid::new_v4(),
                        menu_id: m_kopsu_warga.id,
                        menu_name: m_kopsu_warga.name.clone(),
                        station: KitchenStation::Bar,
                        quantity: 2,
                        unit_price: m_kopsu_warga.base_price,
                        selected_variants: vec!["Ice".into(), "Less Sugar".into()],
                        allergy_note: None,
                        recipe_steps: m_kopsu_warga.recipe_steps.clone(),
                        recipe_specs: m_kopsu_warga.recipe_specs.clone(),
                        item_status: OrderStatus::Preparing,
                    },
                    OrderItem {
                        id: Uuid::new_v4(),
                        menu_id: m_matcha_pastry.id,
                        menu_name: m_matcha_pastry.name.clone(),
                        station: KitchenStation::Pastry,
                        quantity: 1,
                        unit_price: m_matcha_pastry.base_price,
                        selected_variants: vec!["Hangatkan".into()],
                        allergy_note: None,
                        recipe_steps: m_matcha_pastry.recipe_steps.clone(),
                        recipe_specs: m_matcha_pastry.recipe_specs.clone(),
                        item_status: OrderStatus::Ready,
                    },
                ],
                subtotal: 87000,
                discount_amount: 0,
                service_charge: 4350,
                pbjt_tax: 9135,
                grand_total: 100485,
                estimated_minutes: 7,
                promo_code: None,
                customer_note: Some("Antar ke area pendopo samping taman".into()),
                payment_status: PaymentStatus::Pending,
                created_at: now - Duration::minutes(8),
                updated_at: now - Duration::minutes(3),
            },
            Order {
                id: order_2_id,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                table_session_id: Some(session_m02_id),
                table_label: Some("Joglo 02".into()),
                booking_id: None,
                order_number: "PWK-1042".into(),
                order_type: OrderType::DineIn,
                status: OrderStatus::Received,
                items: vec![
                    OrderItem {
                        id: Uuid::new_v4(),
                        menu_id: m_maranggi.id,
                        menu_name: m_maranggi.name.clone(),
                        station: KitchenStation::HotKitchen,
                        quantity: 1,
                        unit_price: m_maranggi.base_price,
                        selected_variants: vec![],
                        allergy_note: Some("SAMBAL KECAP DIPISAH".into()),
                        recipe_steps: m_maranggi.recipe_steps.clone(),
                        recipe_specs: m_maranggi.recipe_specs.clone(),
                        item_status: OrderStatus::Received,
                    },
                    OrderItem {
                        id: Uuid::new_v4(),
                        menu_id: m_velvet.id,
                        menu_name: m_velvet.name.clone(),
                        station: KitchenStation::Bar,
                        quantity: 1,
                        unit_price: m_velvet.base_price,
                        selected_variants: vec!["Ice".into()],
                        allergy_note: None,
                        recipe_steps: m_velvet.recipe_steps.clone(),
                        recipe_specs: m_velvet.recipe_specs.clone(),
                        item_status: OrderStatus::Received,
                    },
                ],
                subtotal: 105000,
                discount_amount: 0,
                service_charge: 5250,
                pbjt_tax: 11025,
                grand_total: 121275,
                estimated_minutes: 14,
                promo_code: None,
                customer_note: None,
                payment_status: PaymentStatus::Paid,
                created_at: now - Duration::minutes(13),
                updated_at: now - Duration::minutes(13),
            },
            Order {
                id: order_3_id,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                table_session_id: None,
                table_label: Some("Takeaway #09".into()),
                booking_id: None,
                order_number: "PWK-1043".into(),
                order_type: OrderType::Takeaway,
                status: OrderStatus::Ready,
                items: vec![OrderItem {
                    id: Uuid::new_v4(),
                    menu_id: m_kopsu_warga.id,
                    menu_name: m_kopsu_warga.name.clone(),
                    station: KitchenStation::Bar,
                    quantity: 2,
                    unit_price: m_kopsu_warga.base_price,
                    selected_variants: vec!["Ice".into(), "Normal Sugar".into()],
                    allergy_note: None,
                    recipe_steps: m_kopsu_warga.recipe_steps.clone(),
                    recipe_specs: m_kopsu_warga.recipe_specs.clone(),
                    item_status: OrderStatus::Ready,
                }],
                subtotal: 50000,
                discount_amount: 0,
                service_charge: 0,
                pbjt_tax: 5000,
                grand_total: 55000,
                estimated_minutes: 5,
                promo_code: None,
                customer_note: Some("Cup carrier 2 gelas".into()),
                payment_status: PaymentStatus::Paid,
                created_at: now - Duration::minutes(16),
                updated_at: now - Duration::minutes(2),
            },
        ];

        let audit_logs = vec![
            AuditLog {
                id: Uuid::new_v4(),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                actor_name: "Arif Wicaksono".into(),
                action: "catalog_imported".into(),
                entity_type: "menu".into(),
                entity_id: None,
                details: format!(
                    "Impor katalog resmi pendopomenu.pdf berhasil ({} item menu Pendopo Coffee)",
                    menus.len() - 1
                ),
                created_at: now - Duration::minutes(30),
            },
            AuditLog {
                id: Uuid::new_v4(),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                actor_name: "Dimas Pratama".into(),
                action: "shift_opened".into(),
                entity_type: "shift".into(),
                entity_id: Some(shifts[0].id),
                details: "Shift pagi Pendopo Purwakarta dibuka dengan kas awal Rp1.500.000".into(),
                created_at: now - Duration::hours(4),
            },
        ];

        let payment_settings = vec![
            PaymentGatewaySettings {
                tenant_id: TENANT_KOPI_BOTANI,
                provider: "midtrans".to_string(),
                merchant_id: "G1026-PENDOPO-PWK".to_string(),
                api_key_masked: "SB-Mid-server-••••••••4821".to_string(),
                webhook_secret_configured: true,
                environment: "sandbox".to_string(),
                merchant_tier: MerchantTier::Micro,
                qris_enabled: true,
                cash_enabled: true,
            },
            PaymentGatewaySettings {
                tenant_id: TENANT_SENJA,
                provider: "xendit".to_string(),
                merchant_id: "XND-SENJA-882".to_string(),
                api_key_masked: "xnd_development_••••••••9102".to_string(),
                webhook_secret_configured: true,
                environment: "sandbox".to_string(),
                merchant_tier: MerchantTier::SmallMediumLarge,
                qris_enabled: true,
                cash_enabled: true,
            },
        ];

        let landing_configs = vec![LandingPageConfig {
            tenant_id: TENANT_KOPI_BOTANI,
            promo_bar_enabled: true,
            promo_bar_text: "PROMO PENDOPO COFFEE PURWAKARTA: Kode BOTANI15 Diskon 15% QR Order & PENDOPO20K Happy Hour Sore!".into(),
            brand_name: "Pendopo Coffee".into(),
            brand_subtitle: "Purwakarta • #TimelessCoffee".into(),
            logo_url: "".into(),
            navbar_cta_label: "Pesan Meja Sekarang!".into(),
            hero_badge_text: "Pendopo Coffee Purwakarta".into(),
            hero_rating_text: "4.8 Google Reviews".into(),
            hero_title_line1: "Ruang Joglo Asri & Kopi Spesialti di".into(),
            hero_title_highlight: "Purwakarta!".into(),
            hero_description: "Terinspirasi warisan pendopo Jawa terbuka di tengah taman hijau asri kawasan Sadang. Nikmati lebih dari 100 pilihan menu mulai dari Kopi Susu Warga, Matcha, Sate Maranggi Authentic, hingga Pastry segar — pesan via QR tanpa antre!".into(),
            hero_primary_cta_label: "Booking Meja Taman / Joglo".into(),
            hero_secondary_cta_label: "Pesan Menu via QR".into(),
            hero_image_url: "/images/pendopo/hero-pendopo.jpg".into(),
            booking_widget_enabled: true,
            booking_widget_title: "Booking Cepat".into(),
            booking_widget_favorite_note: "Sore – Malam".into(),
            booking_widget_cta_label: "Temukan Meja!".into(),
            booking_widget_time_slots: vec![
                "11:00 WIB".into(),
                "16:00 WIB (Golden Hour)".into(),
                "18:30 WIB".into(),
                "20:00 WIB".into(),
            ],
            gallery_enabled: true,
            gallery_badge: "Galeri Suasana Purwakarta".into(),
            gallery_title: "Asri di Siang Hari, Estetik & Hangat Saat Senja".into(),
            instagram_handle: "@pendopo.coffee".into(),
            instagram_url: "https://www.instagram.com/pendopo.coffee/".into(),
            gallery_items: vec![
                GalleryPhotoItem {
                    id: "gal-1".into(),
                    src: "/images/pendopo/hero-pendopo.jpg".into(),
                    title: "Pendopo Joglo & Taman Hijau".into(),
                    tag: "Area Utama & Outdoor".into(),
                    desc: "Perpaduan arsitektur Joglo Jawa terbuka di tengah taman tropis asri yang sejuk sepanjang hari.".into(),
                    color_theme: "mint".into(),
                },
                GalleryPhotoItem {
                    id: "gal-2".into(),
                    src: "/images/pendopo/dusk-garden.jpg".into(),
                    title: "Pesona Sore & Lampu Taman".into(),
                    tag: "Golden Hour Favorit".into(),
                    desc: "Waktu favorit pengunjung Purwakarta — lampu gantung temaram menghadirkan suasana hangat dan romantis.".into(),
                    color_theme: "butter".into(),
                },
                GalleryPhotoItem {
                    id: "gal-3".into(),
                    src: "/images/pendopo/interior-joglo.jpg".into(),
                    title: "Ruang Joglo Nyaman untuk WFC".into(),
                    tag: "Indoor & Semi-Outdoor".into(),
                    desc: "Ruang luas dengan ukiran kayu jati hangat, sirkulasi udara alami, nyaman untuk WFC maupun kumpul keluarga.".into(),
                    color_theme: "sky".into(),
                },
                GalleryPhotoItem {
                    id: "gal-4".into(),
                    src: "/images/pendopo/signature-table.jpg".into(),
                    title: "Racikan Signature & Pastry Harian".into(),
                    tag: "109 Pilihan Menu".into(),
                    desc: "Dari Kopi Susu Warga, Matcha, Sate Maranggi Authentic hingga Pastry & Bakery panggang segar.".into(),
                    color_theme: "pink".into(),
                },
            ],
            menu_section_title: "Buku Menu Resmi Pendopo Coffee".into(),
            menu_section_subtitle: "Katalog lengkap langsung dari buku menu resmi — harga & stok sinkron real-time dengan POS dan QR Meja".into(),
            menu_default_limit: 8,
            story_enabled: true,
            story_badge: "Kilas Pendopo Coffee".into(),
            story_title: "Bukan Sekadar Bangunan, Tapi Tempat di Mana Hati Berkumpul".into(),
            story_body: "Terinspirasi dari warisan arsitektur Jawa yang penuh makna, Pendopo Coffee merupakan ruang terbuka tak berbatas dinding tempat para tamu disambut dengan ketulusan. Kami percaya kopi bukan sekadar minuman, melainkan penghubung antara hati yang rindu berbincang, tawa yang ingin ditampung, dan waktu yang ingin diperlambat.".into(),
            story_image_url: "/images/pendopo/joglo-ceiling-real.jpg".into(),
            story_image_caption: "Detail ukiran kayu jati asli Joglo Pendopo Coffee • #TimelessCoffee".into(),
            branches_section_enabled: true,
            footer_copyright: "© 2026 Pendopo Coffee Purwakarta • #TimelessCoffee".into(),
        }];

        let receipt_configs = vec![ReceiptConfig {
            tenant_id: TENANT_KOPI_BOTANI,
            paper_width_mm: 58,
            show_logo: false,
            logo_url: "".into(),
            store_name: "PENDOPO COFFEE".into(),
            branch_subtitle: "Purwakarta (Sadang)".into(),
            address_line1: "Jl. Veteran / Sadang No.15".into(),
            address_line2: "Mulyamekar, Purwakarta 41151".into(),
            phone: "Telp: 0264-8304821".into(),
            show_cashier_name: true,
            show_table_info: true,
            show_item_notes: true,
            show_tax_breakdown: true,
            show_kitchen_status: true,
            show_wifi_info: true,
            wifi_name: "PendopoCoffee_Free".into(),
            wifi_password: "kopipendopo".into(),
            footer_line1: "Terima kasih telah berkunjung!".into(),
            footer_line2: "@pendopo.coffee • #TimelessCoffee".into(),
            silent_print_enabled: true,
            printer_name: "".into(),
        }];

        let events = vec![
            CafeEvent {
                id: Uuid::from_u128(0xeeee0001_0000_0000_0000_000000000001),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                title: "Live Music Acoustic Senja di Pendopo".into(),
                category: "Live Music".into(),
                event_date: "Setiap Sabtu Malam".into(),
                event_time: "19:00 - 22:30 WIB".into(),
                location_area: "Panggung Taman Outdoor & Gazebo".into(),
                performer_or_host: "Senja Acoustic Band Purwakarta".into(),
                description: "Nikmati alunan akustik santai di bawah lampu taman temaram sambil menyeruput Kopi Susu Warga dan Sate Maranggi bersama teman & keluarga.".into(),
                poster_url: "/images/pendopo/dusk-garden.jpg".into(),
                ticket_label: "Gratis Masuk • Min. Order Rp50.000".into(),
                is_featured: true,
                is_published: true,
                created_at: now - Duration::days(3),
            },
            CafeEvent {
                id: Uuid::from_u128(0xeeee0002_0000_0000_0000_000000000002),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                title: "Nonton Bareng Big Match Bola — Layar Lebar".into(),
                category: "Nobar Bola".into(),
                event_date: "Minggu, 21 Des 2026".into(),
                event_time: "20:00 WIB - Selesai".into(),
                location_area: "Area Joglo Utama & Taman Outdoor".into(),
                performer_or_host: "Giant Screen HD + Paket Snack Nobar".into(),
                description: "Keseruan nonton bareng pertandingan big match di ruang Joglo terbuka dengan layar lebar HD, sound system jernih, dan promo platter rame-rame!".into(),
                poster_url: "/images/pendopo/hero-pendopo.jpg".into(),
                ticket_label: "Gratis • Amankan Meja Lebih Awal!".into(),
                is_featured: true,
                is_published: true,
                created_at: now - Duration::days(2),
            },
            CafeEvent {
                id: Uuid::from_u128(0xeeee0003_0000_0000_0000_000000000003),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                title: "Coffee Cupping & Manual Brew V60 Class".into(),
                category: "Workshop".into(),
                event_date: "Sabtu, 27 Des 2026".into(),
                event_time: "10:00 - 12:30 WIB".into(),
                location_area: "Coffee Bar Joglo Utama".into(),
                performer_or_host: "Head Barista Pendopo Coffee".into(),
                description: "Belajar langsung teknik seduh manual V60, mengenal karakter biji Arabika Gayo & Jawa Barat, serta mencicipi 4 origin spesialti.".into(),
                poster_url: "/images/pendopo/signature-table.jpg".into(),
                ticket_label: "HTM Rp75.000 (Termasuk Beans 100g)".into(),
                is_featured: false,
                is_published: true,
                created_at: now - Duration::days(1),
            },
        ];

        let facilities = vec![
            CafeFacility {
                id: Uuid::from_u128(0xffff0001_0000_0000_0000_000000000001),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                name: "VIP Karaoke Room — Pendopo Lounge".into(),
                category: "Karaoke".into(),
                tagline: "Ruang Karaoke Privat Kedap Suara • Sound Pro".into(),
                description: "Ruang karaoke VIP bernuansa kayu hangat & modern untuk kumpul keluarga, ulang tahun, arisan, hingga nongkrong seru bareng teman. Bisa pesan kopi, sate maranggi, dan camilan langsung diantar ke ruangan!".into(),
                base_price: 75000,
                pricing_unit: "per jam".into(),
                capacity_label: "6–10 Orang".into(),
                operating_hours: "11:00 – 22:00 WIB".into(),
                location_area: "Ruang VIP Lantai 1 (Samping Joglo)".into(),
                highlights: vec![
                    "Smart TV 65\" + Koleksi Lagu Update & YouTube Karaoke".into(),
                    "2 Mic Wireless Pro + Speaker Subwoofer Jernih".into(),
                    "AC Dingin, Sofa Nyaman & Kedap Suara".into(),
                    "Bisa Pesan Makan & Minum Langsung dari Ruangan".into(),
                ],
                packages: vec![
                    FacilityPackage {
                        name: "Reguler 1 Jam".into(),
                        duration_or_note: "60 Menit • Maks 10 Orang".into(),
                        price: 75000,
                    },
                    FacilityPackage {
                        name: "Paket Hemat 2 Jam".into(),
                        duration_or_note: "120 Menit • Hemat Rp15.000".into(),
                        price: 135000,
                    },
                    FacilityPackage {
                        name: "Paket Rame-Rame 3 Jam + F&B".into(),
                        duration_or_note: "3 Jam + 1 Mix Platter + 4 Minuman".into(),
                        price: 245000,
                    },
                ],
                image_url: "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=900&q=80".into(),
                is_bookable: true,
                show_in_menu: true,
                linked_menu_id: Some(m_karaoke_vip),
                is_featured: true,
                is_published: true,
                created_at: now - Duration::days(4),
            },
            CafeFacility {
                id: Uuid::from_u128(0xffff0002_0000_0000_0000_000000000002),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                name: "Mini Karaoke Box — Couple & Friends".into(),
                category: "Karaoke".into(),
                tagline: "Ruang Privat Cozy untuk 2–5 Orang".into(),
                description: "Pilihan pas untuk nyanyi santai berdua atau geng kecil tanpa harus sewa ruangan besar. Harga ramah di kantong dengan kualitas audio tetap jernih & bebas pesan semua menu kafe.".into(),
                base_price: 50000,
                pricing_unit: "per jam".into(),
                capacity_label: "2–5 Orang".into(),
                operating_hours: "11:00 – 22:00 WIB".into(),
                location_area: "Area Indoor Lounge".into(),
                highlights: vec![
                    "Smart TV 50\" + Sistem Karaoke Lengkap".into(),
                    "2 Mic Wireless & Pencahayaan Ambient".into(),
                    "Ruang Privat Full AC & Wi-Fi Kencang".into(),
                ],
                packages: vec![
                    FacilityPackage {
                        name: "Reguler 1 Jam".into(),
                        duration_or_note: "60 Menit • Maks 5 Orang".into(),
                        price: 50000,
                    },
                    FacilityPackage {
                        name: "Paket Santai 2 Jam".into(),
                        duration_or_note: "120 Menit • Hemat Rp10.000".into(),
                        price: 90000,
                    },
                ],
                image_url: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=80".into(),
                is_bookable: true,
                show_in_menu: true,
                linked_menu_id: Some(m_karaoke_mini),
                is_featured: false,
                is_published: true,
                created_at: now - Duration::days(3),
            },
        ];

        // Seed Operational Expenses, GPS/Face Attendance Settings, Employees, Attendance & Payroll (CMS)
        let wib = chrono::FixedOffset::east_opt(7 * 3600).unwrap();
        let today_wib = now.with_timezone(&wib);
        let today_str = today_wib.format("%Y-%m-%d").to_string();
        let yesterday_str = (today_wib - Duration::days(1)).format("%Y-%m-%d").to_string();
        let two_days_ago_str = (today_wib - Duration::days(2)).format("%Y-%m-%d").to_string();
        let current_month = today_wib.format("%Y-%m").to_string();

        let operational_expenses = vec![
            OperationalExpense {
                id: Uuid::from_u128(0xae000001_0000_0000_0000_000000000001),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                category: "Listrik & Air".into(),
                description: "Token Listrik PLN Area Joglo & Ruang Karaoke VIP".into(),
                amount: 450_000,
                expense_date: two_days_ago_str.clone(),
                payment_source: "Transfer Bank".into(),
                recorded_by: "Arif Wicaksono".into(),
                created_at: now - Duration::days(2),
            },
            OperationalExpense {
                id: Uuid::from_u128(0xae000002_0000_0000_0000_000000000002),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                category: "Belanja Bahan".into(),
                description: "Es Kristal, Cup Sablon Pendopo & Sedotan Kertas".into(),
                amount: 285_000,
                expense_date: yesterday_str.clone(),
                payment_source: "Kas Tunai".into(),
                recorded_by: "Rina Sari".into(),
                created_at: now - Duration::days(1),
            },
            OperationalExpense {
                id: Uuid::from_u128(0xae000003_0000_0000_0000_000000000003),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: Some(BRANCH_KEMANG),
                category: "Internet & IT".into(),
                description: "Tagihan Wi-Fi Biznet Kafe (100 Mbps)".into(),
                amount: 375_000,
                expense_date: today_str.clone(),
                payment_source: "Transfer Bank".into(),
                recorded_by: "Arif Wicaksono".into(),
                created_at: now - Duration::hours(4),
            },
        ];

        let attendance_settings = vec![AttendanceSettings {
            tenant_id: TENANT_KOPI_BOTANI,
            cafe_latitude: -6.5441,
            cafe_longitude: 107.4462,
            location_label: "Pendopo Coffee Purwakarta (Jl. Veteran / Sadang No.15)".into(),
            max_radius_meters: 150,
            require_gps: true,
            strict_radius_block: true,
            require_face_detection: true,
            late_tolerance_minutes: 10,
            allow_self_service_portal: true,
        }];

        let emp_1 = Uuid::from_u128(0xee000001_0000_0000_0000_000000000001);
        let emp_2 = Uuid::from_u128(0xee000002_0000_0000_0000_000000000002);
        let emp_3 = Uuid::from_u128(0xee000003_0000_0000_0000_000000000003);
        let emp_4 = Uuid::from_u128(0xee000004_0000_0000_0000_000000000004);
        let emp_5 = Uuid::from_u128(0xee000005_0000_0000_0000_000000000005);

        let employees = vec![
            Employee {
                id: emp_1,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                user_id: Some(Uuid::from_u128(0x22220002_0000_0000_0000_000000000002)),
                employee_code: "EMP-001".into(),
                full_name: "Arif Wicaksono".into(),
                position: "Manajer Cabang".into(),
                employment_status: "Tetap".into(),
                phone: "081234567801".into(),
                bank_name: "BCA".into(),
                bank_account: "1234567890".into(),
                join_date: "2024-03-01".into(),
                salary_type: SalaryType::Monthly,
                base_salary: 4_500_000,
                daily_allowance: 35_000,
                overtime_rate_per_hour: 30_000,
                late_penalty: 25_000,
                shift_start: "09:00".into(),
                shift_end: "18:00".into(),
                pin_hash: hash_secret("1122", "emp-pin-001"),
                is_active: true,
                created_at: now - Duration::days(300),
            },
            Employee {
                id: emp_2,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                user_id: Some(Uuid::from_u128(0x22220003_0000_0000_0000_000000000003)),
                employee_code: "EMP-002".into(),
                full_name: "Rina Sari".into(),
                position: "Kasir Senior".into(),
                employment_status: "Tetap".into(),
                phone: "081234567802".into(),
                bank_name: "BRI".into(),
                bank_account: "009988776655".into(),
                join_date: "2024-05-15".into(),
                salary_type: SalaryType::Monthly,
                base_salary: 3_100_000,
                daily_allowance: 25_000,
                overtime_rate_per_hour: 22_000,
                late_penalty: 20_000,
                shift_start: "09:30".into(),
                shift_end: "18:00".into(),
                pin_hash: hash_secret("1234", "emp-pin-002"),
                is_active: true,
                created_at: now - Duration::days(240),
            },
            Employee {
                id: emp_3,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                user_id: None,
                employee_code: "EMP-003".into(),
                full_name: "Dimas Pratama".into(),
                position: "Head Barista".into(),
                employment_status: "Tetap".into(),
                phone: "081234567803".into(),
                bank_name: "Mandiri".into(),
                bank_account: "131000445566".into(),
                join_date: "2024-06-01".into(),
                salary_type: SalaryType::Monthly,
                base_salary: 3_400_000,
                daily_allowance: 25_000,
                overtime_rate_per_hour: 25_000,
                late_penalty: 20_000,
                shift_start: "10:00".into(),
                shift_end: "19:00".into(),
                pin_hash: hash_secret("2222", "emp-pin-003"),
                is_active: true,
                created_at: now - Duration::days(210),
            },
            Employee {
                id: emp_4,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                user_id: Some(Uuid::from_u128(0x22220004_0000_0000_0000_000000000004)),
                employee_code: "EMP-004".into(),
                full_name: "Budi Santoso".into(),
                position: "Koki / Kitchen".into(),
                employment_status: "Tetap".into(),
                phone: "081234567804".into(),
                bank_name: "BCA".into(),
                bank_account: "8877665544".into(),
                join_date: "2024-08-10".into(),
                salary_type: SalaryType::Monthly,
                base_salary: 3_250_000,
                daily_allowance: 25_000,
                overtime_rate_per_hour: 22_000,
                late_penalty: 20_000,
                shift_start: "10:00".into(),
                shift_end: "19:00".into(),
                pin_hash: hash_secret("5678", "emp-pin-004"),
                is_active: true,
                created_at: now - Duration::days(180),
            },
            Employee {
                id: emp_5,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                user_id: None,
                employee_code: "EMP-005".into(),
                full_name: "Nadia Putri".into(),
                position: "Server / Waiter".into(),
                employment_status: "Part-Time".into(),
                phone: "081234567805".into(),
                bank_name: "BCA".into(),
                bank_account: "5544332211".into(),
                join_date: "2025-02-01".into(),
                salary_type: SalaryType::Daily,
                base_salary: 120_000,
                daily_allowance: 20_000,
                overtime_rate_per_hour: 18_000,
                late_penalty: 15_000,
                shift_start: "14:00".into(),
                shift_end: "22:00".into(),
                pin_hash: hash_secret("3333", "emp-pin-005"),
                is_active: true,
                created_at: now - Duration::days(90),
            },
        ];

        let attendance_records = vec![
            AttendanceRecord {
                id: Uuid::from_u128(0xaa000001_0000_0000_0000_000000000001),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                employee_id: emp_1,
                employee_name: "Arif Wicaksono".into(),
                employee_code: "EMP-001".into(),
                position: "Manajer Cabang".into(),
                work_date: yesterday_str.clone(),
                status: AttendanceStatus::Present,
                clock_in_at: Some(now - Duration::days(1) - Duration::hours(8)),
                clock_out_at: Some(now - Duration::days(1)),
                late_minutes: 0,
                work_minutes: 540,
                overtime_minutes: 0,
                clock_in_lat: Some(-6.54412),
                clock_in_lng: Some(107.44618),
                clock_in_distance_m: Some(8),
                clock_in_photo_url: None,
                clock_out_lat: Some(-6.54411),
                clock_out_lng: Some(107.44621),
                clock_out_distance_m: Some(5),
                clock_out_photo_url: None,
                face_verified: true,
                face_confidence: 96,
                out_of_radius: false,
                notes: Some("Absen GPS & Wajah terverifikasi".into()),
                verified_by: Some("GPS + FaceAI".into()),
                created_at: now - Duration::days(1),
            },
            AttendanceRecord {
                id: Uuid::from_u128(0xaa000002_0000_0000_0000_000000000002),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                employee_id: emp_2,
                employee_name: "Rina Sari".into(),
                employee_code: "EMP-002".into(),
                position: "Kasir Senior".into(),
                work_date: yesterday_str.clone(),
                status: AttendanceStatus::Present,
                clock_in_at: Some(now - Duration::days(1) - Duration::hours(9)),
                clock_out_at: Some(now - Duration::days(1)),
                late_minutes: 0,
                work_minutes: 570,
                overtime_minutes: 60,
                clock_in_lat: Some(-6.54415),
                clock_in_lng: Some(107.44625),
                clock_in_distance_m: Some(12),
                clock_in_photo_url: None,
                clock_out_lat: Some(-6.54413),
                clock_out_lng: Some(107.44622),
                clock_out_distance_m: Some(9),
                clock_out_photo_url: None,
                face_verified: true,
                face_confidence: 94,
                out_of_radius: false,
                notes: Some("Lembur tutup shift malam 1 jam".into()),
                verified_by: Some("GPS + FaceAI".into()),
                created_at: now - Duration::days(1),
            },
            AttendanceRecord {
                id: Uuid::from_u128(0xaa000003_0000_0000_0000_000000000003),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                employee_id: emp_3,
                employee_name: "Dimas Pratama".into(),
                employee_code: "EMP-003".into(),
                position: "Head Barista".into(),
                work_date: yesterday_str.clone(),
                status: AttendanceStatus::Late,
                clock_in_at: Some(now - Duration::days(1) - Duration::hours(7)),
                clock_out_at: Some(now - Duration::days(1)),
                late_minutes: 18,
                work_minutes: 510,
                overtime_minutes: 0,
                clock_in_lat: Some(-6.54418),
                clock_in_lng: Some(107.44628),
                clock_in_distance_m: Some(19),
                clock_in_photo_url: None,
                clock_out_lat: Some(-6.54412),
                clock_out_lng: Some(107.44620),
                clock_out_distance_m: Some(6),
                clock_out_photo_url: None,
                face_verified: true,
                face_confidence: 92,
                out_of_radius: false,
                notes: Some("Terlambat 18 menit (hujan deras)".into()),
                verified_by: Some("GPS + FaceAI".into()),
                created_at: now - Duration::days(1),
            },
            AttendanceRecord {
                id: Uuid::from_u128(0xaa000004_0000_0000_0000_000000000004),
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                employee_id: emp_5,
                employee_name: "Nadia Putri".into(),
                employee_code: "EMP-005".into(),
                position: "Server / Waiter".into(),
                work_date: yesterday_str.clone(),
                status: AttendanceStatus::Present,
                clock_in_at: Some(now - Duration::days(1) - Duration::hours(8)),
                clock_out_at: Some(now - Duration::days(1)),
                late_minutes: 0,
                work_minutes: 480,
                overtime_minutes: 0,
                clock_in_lat: Some(-6.54410),
                clock_in_lng: Some(107.44619),
                clock_in_distance_m: Some(4),
                clock_in_photo_url: None,
                clock_out_lat: Some(-6.54410),
                clock_out_lng: Some(107.44619),
                clock_out_distance_m: Some(4),
                clock_out_photo_url: None,
                face_verified: true,
                face_confidence: 95,
                out_of_radius: false,
                notes: Some("Absen Shift Sore GPS + Wajah".into()),
                verified_by: Some("GPS + FaceAI".into()),
                created_at: now - Duration::days(1),
            },
        ];

        // Seed 1 sample Payroll run (Draft) for current month so Payslip preview works immediately
        let pr_id = Uuid::from_u128(0xbb000001_0000_0000_0000_000000000001);
        let payroll_items = vec![
            PayrollItem {
                id: Uuid::from_u128(0xbc000001_0000_0000_0000_000000000001),
                payroll_run_id: pr_id,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                employee_id: emp_1,
                employee_code: "EMP-001".into(),
                employee_name: "Arif Wicaksono".into(),
                position: "Manajer Cabang".into(),
                bank_name: "BCA".into(),
                bank_account: "1234567890".into(),
                phone: "081234567801".into(),
                salary_type: SalaryType::Monthly,
                period_month: current_month.clone(),
                present_days: 22,
                late_count: 0,
                absent_days: 0,
                total_work_hours: 198.0,
                overtime_hours: 4.0,
                base_pay: 4_500_000,
                allowance_pay: 770_000,
                overtime_pay: 120_000,
                bonus_pay: 250_000,
                late_deduction: 0,
                absent_deduction: 0,
                cash_advance_deduction: 0,
                other_deduction: 0,
                gross_pay: 5_640_000,
                total_deductions: 0,
                net_pay: 5_640_000,
                notes: "Bonus target operasional tercapai".into(),
            },
            PayrollItem {
                id: Uuid::from_u128(0xbc000002_0000_0000_0000_000000000002),
                payroll_run_id: pr_id,
                tenant_id: TENANT_KOPI_BOTANI,
                branch_id: BRANCH_KEMANG,
                employee_id: emp_2,
                employee_code: "EMP-002".into(),
                employee_name: "Rina Sari".into(),
                position: "Kasir Senior".into(),
                bank_name: "BRI".into(),
                bank_account: "009988776655".into(),
                phone: "081234567802".into(),
                salary_type: SalaryType::Monthly,
                period_month: current_month.clone(),
                present_days: 24,
                late_count: 0,
                absent_days: 0,
                total_work_hours: 206.0,
                overtime_hours: 6.0,
                base_pay: 3_100_000,
                allowance_pay: 600_000,
                overtime_pay: 132_000,
                bonus_pay: 150_000,
                late_deduction: 0,
                absent_deduction: 0,
                cash_advance_deduction: 0,
                other_deduction: 0,
                gross_pay: 3_982_000,
                total_deductions: 0,
                net_pay: 3_982_000,
                notes: "Zero variance tutup shift kasir".into(),
            },
        ];

        let payroll_runs = vec![PayrollRun {
            id: pr_id,
            tenant_id: TENANT_KOPI_BOTANI,
            branch_id: Some(BRANCH_KEMANG),
            period_month: current_month.clone(),
            period_label: format!("Periode {}", current_month),
            status: PayrollStatus::Draft,
            total_employees: payroll_items.len(),
            total_gross_pay: payroll_items.iter().map(|i| i.gross_pay).sum(),
            total_deductions: payroll_items.iter().map(|i| i.total_deductions).sum(),
            total_net_pay: payroll_items.iter().map(|i| i.net_pay).sum(),
            payment_method: "Transfer Bank".into(),
            approved_by: None,
            paid_at: None,
            created_by: "Owner Pendopo Coffee".into(),
            created_at: now - Duration::hours(6),
        }];

        Self {
            tenants,
            branches,
            users,
            tables,
            floor_landmarks,
            table_sessions,
            bookings,
            menus,
            branch_menu_overrides,
            ingredients,
            stock_movements: vec![],
            promos,
            shifts,
            orders,
            payments: vec![],
            payment_settings,
            landing_configs,
            receipt_configs,
            events,
            facilities,
            operational_expenses,
            attendance_settings,
            employees,
            attendance_records,
            payroll_runs,
            payroll_items,
            network_security: NetworkSecurityConfig {
                tenant_id: TENANT_KOPI_BOTANI,
                local_only_pos_kds: true,
                block_dashboard_from_public: false,
                allowed_staff_ips: vec![],
                device_lock_enabled: false,
            },
            authorized_devices: vec![],
            device_pairing_codes: vec![],
            setup_completed: true,
            audit_logs,
            order_seq: 1044,
        }
    }
}
