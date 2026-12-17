-- ============================================================================
-- Migration 0001: Core Multi-Tenant & Multi-Branch Cafe SaaS Schema
-- Entities: tenants, subscriptions, branches, roles, users, tables,
--           table_sessions, bookings, menus, variants, branch_menu_overrides,
--           ingredients, recipes, stock_movements, promos, shifts,
--           orders, order_items, payments, audit_logs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ----------------------------------------------------------------------------
-- 1. Tenants & SaaS Subscriptions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenants (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    logo_url        TEXT,
    primary_color   TEXT NOT NULL DEFAULT '#12291F',
    accent_color    TEXT NOT NULL DEFAULT '#C9A24B',
    subdomain       TEXT UNIQUE,
    merchant_tier   TEXT NOT NULL DEFAULT 'micro' CHECK (merchant_tier IN ('micro', 'small_medium_large')),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    plan_code           TEXT NOT NULL CHECK (plan_code IN ('starter', 'pro', 'bisnis')),
    price_per_branch    BIGINT NOT NULL CHECK (price_per_branch >= 0),
    branch_limit        INT NOT NULL DEFAULT 1,
    status              TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('trial', 'active', 'past_due', 'cancelled')),
    current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    current_period_end  TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. Branches
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS branches (
    id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id               UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    slug                    TEXT NOT NULL,
    name                    TEXT NOT NULL,
    city                    TEXT NOT NULL,
    address                 TEXT NOT NULL,
    phone                   TEXT,
    opening_hours           TEXT NOT NULL DEFAULT '08:00 - 22:00',
    pbjt_rate_bps           INT NOT NULL DEFAULT 1000,   -- 10.00% = 1000 bps
    service_charge_bps      INT NOT NULL DEFAULT 500,    -- 5.00% = 500 bps
    qris_merchant_id        TEXT,
    late_policy_minutes     INT NOT NULL DEFAULT 15,
    dp_refund_policy        TEXT NOT NULL DEFAULT 'DP dapat dikembalikan penuh jika batal minimal 3 jam sebelum jadwal.',
    is_open                 BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_branches_tenant ON branches(tenant_id);

-- ----------------------------------------------------------------------------
-- 3. Roles & Users (RBAC + Cashier PIN + 2FA flag)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code        TEXT NOT NULL UNIQUE CHECK (code IN (
                    'super_admin', 'owner', 'branch_manager',
                    'cashier', 'kitchen', 'waiter', 'customer'
                )),
    label       TEXT NOT NULL,
    permissions JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS users (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID REFERENCES tenants(id) ON DELETE CASCADE, -- NULL only for platform super_admin
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    role_code       TEXT NOT NULL REFERENCES roles(code),
    full_name       TEXT NOT NULL,
    email           TEXT NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    cashier_pin_hash TEXT,
    totp_enabled    BOOLEAN NOT NULL DEFAULT FALSE,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);

-- ----------------------------------------------------------------------------
-- 4. Tables, Active Table Sessions (QR + PIN), & Bookings (Anti-Overlap)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tables (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id       UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    code            TEXT NOT NULL,       -- e.g. 'T01', 'M12'
    label           TEXT NOT NULL,       -- e.g. 'Meja 12'
    floor           TEXT NOT NULL DEFAULT 'Lantai 1 • Area Utama',
    capacity        INT NOT NULL CHECK (capacity > 0),
    pos_x           INT NOT NULL DEFAULT 0,
    pos_y           INT NOT NULL DEFAULT 0,
    shape           TEXT NOT NULL DEFAULT 'rect' CHECK (shape IN ('rect', 'round', 'booth')),
    status          TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'reserved', 'preorder_ready')),
    qr_token        TEXT NOT NULL UNIQUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (branch_id, code)
);

CREATE INDEX IF NOT EXISTS idx_tables_tenant_branch ON tables(tenant_id, branch_id);

CREATE TABLE IF NOT EXISTS table_sessions (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id       UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    table_id        UUID NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    session_pin     TEXT NOT NULL,       -- 4-digit PIN verified to prevent remote QR abuse
    guest_count     INT NOT NULL DEFAULT 2 CHECK (guest_count > 0),
    opened_by       UUID REFERENCES users(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
    opened_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at       TIMESTAMPTZ
);

-- Only one active session per table at a time
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_session_per_table
    ON table_sessions(table_id) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS bookings (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id       UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    table_id        UUID NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    booking_code    TEXT NOT NULL UNIQUE,
    customer_name   TEXT NOT NULL,
    customer_phone  TEXT NOT NULL,
    guest_count     INT NOT NULL CHECK (guest_count > 0),
    booking_range   TSTZRANGE NOT NULL,
    dp_amount       BIGINT NOT NULL DEFAULT 0 CHECK (dp_amount >= 0),
    dp_paid         BOOLEAN NOT NULL DEFAULT FALSE,
    hold_expires_at TIMESTAMPTZ,
    status          TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN (
                        'pending_payment', 'confirmed', 'checked_in',
                        'completed', 'cancelled', 'expired'
                    )),
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Database-enforced guarantee: reject overlapping active bookings on the same table
    CONSTRAINT bookings_no_table_overlap EXCLUDE USING gist (
        table_id WITH =,
        booking_range WITH &&
    ) WHERE (status IN ('pending_payment', 'confirmed', 'checked_in'))
);

CREATE INDEX IF NOT EXISTS idx_bookings_tenant_branch ON bookings(tenant_id, branch_id);

-- ----------------------------------------------------------------------------
-- 5. Brand-Level Menus, Variants, and Branch Overrides
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS menus (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    sku             TEXT NOT NULL,
    name            TEXT NOT NULL,
    category        TEXT NOT NULL,
    station         TEXT NOT NULL CHECK (station IN ('bar', 'hot_kitchen', 'pastry')),
    description     TEXT NOT NULL DEFAULT '',
    base_price      BIGINT NOT NULL CHECK (base_price >= 0),
    cost_of_goods   BIGINT NOT NULL DEFAULT 0 CHECK (cost_of_goods >= 0),
    prep_minutes    INT NOT NULL DEFAULT 5 CHECK (prep_minutes > 0),
    image_url       TEXT,
    allergens       TEXT[] NOT NULL DEFAULT '{}',
    recipe_steps    TEXT[] NOT NULL DEFAULT '{}',
    is_best_seller_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    sales_30d       INT NOT NULL DEFAULT 0,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, sku)
);

CREATE TABLE IF NOT EXISTS variants (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    menu_id         UUID NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
    group_name      TEXT NOT NULL,       -- e.g. 'Ukuran', 'Gula', 'Es', 'Tambahan'
    option_name     TEXT NOT NULL,       -- e.g. 'Large', 'Less Sugar', 'Oat Milk'
    price_delta     BIGINT NOT NULL DEFAULT 0,
    is_default      BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS branch_menu_overrides (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id       UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    menu_id         UUID NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
    price_override  BIGINT CHECK (price_override >= 0),
    is_available    BOOLEAN NOT NULL DEFAULT TRUE,
    stock_portion   INT,
    UNIQUE (branch_id, menu_id)
);

-- ----------------------------------------------------------------------------
-- 6. Ingredients, Standard Recipes, & Stock Movements
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ingredients (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id       UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    unit            TEXT NOT NULL,       -- e.g. 'gram', 'ml', 'pcs'
    current_stock   NUMERIC(12, 2) NOT NULL DEFAULT 0,
    min_threshold   NUMERIC(12, 2) NOT NULL DEFAULT 0,
    unit_cost       BIGINT NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (branch_id, name)
);

CREATE TABLE IF NOT EXISTS recipes (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    menu_id         UUID NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
    ingredient_id   UUID NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
    quantity        NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
    UNIQUE (menu_id, ingredient_id)
);

CREATE TABLE IF NOT EXISTS stock_movements (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id       UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    ingredient_id   UUID NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
    movement_type   TEXT NOT NULL CHECK (movement_type IN (
                        'purchase', 'sale_deduction', 'waste',
                        'transfer_in', 'transfer_out', 'opname_adjustment'
                    )),
    quantity_delta  NUMERIC(12, 2) NOT NULL,
    reference_id    UUID,
    notes           TEXT,
    created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. Promos & Cashier Shifts
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS promos (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE CASCADE, -- NULL = all branches
    code            TEXT NOT NULL,
    name            TEXT NOT NULL,
    promo_type      TEXT NOT NULL CHECK (promo_type IN (
                        'percent', 'fixed', 'bogo', 'bundle', 'happy_hour', 'voucher'
                    )),
    discount_value  BIGINT NOT NULL CHECK (discount_value >= 0),
    min_spend       BIGINT NOT NULL DEFAULT 0,
    quota_total     INT,
    quota_used      INT NOT NULL DEFAULT 0,
    stackable       BOOLEAN NOT NULL DEFAULT FALSE,
    starts_at       TIMESTAMPTZ NOT NULL,
    ends_at         TIMESTAMPTZ NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS shifts (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id       UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    cashier_id      UUID NOT NULL REFERENCES users(id),
    opening_cash    BIGINT NOT NULL DEFAULT 0,
    expected_cash   BIGINT NOT NULL DEFAULT 0,
    actual_cash     BIGINT,
    status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    opened_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at       TIMESTAMPTZ
);

-- ----------------------------------------------------------------------------
-- 8. Orders, Order Items, Payments (QRIS & Cash), & Audit Logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id           UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    table_session_id    UUID REFERENCES table_sessions(id) ON DELETE SET NULL,
    booking_id          UUID REFERENCES bookings(id) ON DELETE SET NULL,
    shift_id            UUID REFERENCES shifts(id) ON DELETE SET NULL,
    order_number        TEXT NOT NULL,
    order_type          TEXT NOT NULL CHECK (order_type IN ('dine_in', 'takeaway', 'booking_preorder')),
    status              TEXT NOT NULL DEFAULT 'received' CHECK (status IN (
                            'received', 'preparing', 'ready', 'served', 'cancelled', 'refunded'
                        )),
    subtotal            BIGINT NOT NULL DEFAULT 0,
    discount_amount     BIGINT NOT NULL DEFAULT 0,
    service_charge      BIGINT NOT NULL DEFAULT 0,
    pbjt_tax            BIGINT NOT NULL DEFAULT 0,
    grand_total         BIGINT NOT NULL DEFAULT 0,
    estimated_minutes   INT NOT NULL DEFAULT 10,
    promo_code          TEXT,
    customer_note       TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (branch_id, order_number)
);

CREATE INDEX IF NOT EXISTS idx_orders_tenant_branch_status ON orders(tenant_id, branch_id, status);

CREATE TABLE IF NOT EXISTS order_items (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_id         UUID NOT NULL REFERENCES menus(id),
    menu_name       TEXT NOT NULL,
    station         TEXT NOT NULL CHECK (station IN ('bar', 'hot_kitchen', 'pastry')),
    quantity        INT NOT NULL CHECK (quantity > 0),
    unit_price      BIGINT NOT NULL CHECK (unit_price >= 0),
    variants_json   JSONB NOT NULL DEFAULT '[]'::jsonb,
    allergy_note    TEXT,
    item_status     TEXT NOT NULL DEFAULT 'received' CHECK (item_status IN ('received', 'preparing', 'ready', 'served'))
);

CREATE TABLE IF NOT EXISTS payments (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id           UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    order_id            UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    method              TEXT NOT NULL CHECK (method IN ('qris', 'cash')),
    provider            TEXT,            -- e.g. 'midtrans', 'xendit', 'doku', 'cash'
    external_ref        TEXT UNIQUE,     -- Idempotency key for payment webhooks
    qris_payload        TEXT,
    amount              BIGINT NOT NULL CHECK (amount > 0),
    mdr_fee             BIGINT NOT NULL DEFAULT 0,
    status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'refunded')),
    paid_at             TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id       UUID REFERENCES branches(id) ON DELETE SET NULL,
    actor_user_id   UUID REFERENCES users(id) ON DELETE SET NULL,
    action          TEXT NOT NULL,       -- e.g. 'price_change', 'order_void', 'order_refund', 'stock_opname'
    entity_type     TEXT NOT NULL,
    entity_id       UUID,
    before_json     JSONB,
    after_json      JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant ON audit_logs(tenant_id, created_at DESC);
