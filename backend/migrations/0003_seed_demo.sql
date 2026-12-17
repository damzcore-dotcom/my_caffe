-- ============================================================================
-- Migration 0003: Seed Roles & Multi-Tenant Demo Data
-- ============================================================================

INSERT INTO roles (code, label, permissions) VALUES
    ('super_admin',    'Super Admin',         '["*"]'::jsonb),
    ('owner',          'Owner',               '["branches:*","menus:*","promos:*","reports:*","staff:*","orders:*"]'::jsonb),
    ('branch_manager', 'Admin/Manajer Cabang','["menus:write","stock:*","tables:*","bookings:*","promos:branch","orders:void"]'::jsonb),
    ('cashier',        'Kasir',               '["orders:create","payments:create","shifts:manage","tables:session"]'::jsonb),
    ('kitchen',        'Dapur/Barista',       '["kds:read","orders:status","stock:mark_empty"]'::jsonb),
    ('waiter',         'Pelayan',             '["orders:serve","tables:calls"]'::jsonb),
    ('customer',       'Pelanggan',           '["menus:read","bookings:create","orders:self"]'::jsonb)
ON CONFLICT (code) DO NOTHING;

-- Run seed under super_admin context so RLS allows multi-tenant seeding
SET LOCAL app.is_super_admin = 'true';

-- Tenant 1: Kopi Botani Nusantara
INSERT INTO tenants (id, slug, name, primary_color, accent_color, subdomain, merchant_tier)
VALUES (
    '11111111-1111-1111-1111-111111111111',
    'kopi-botani',
    'Kopi Botani Nusantara',
    '#12291F',
    '#C9A24B',
    'kopibotani',
    'micro'
) ON CONFLICT (slug) DO NOTHING;

-- Tenant 2: Senja Roastery (for verifying multi-tenant isolation)
INSERT INTO tenants (id, slug, name, primary_color, accent_color, subdomain, merchant_tier)
VALUES (
    '22222222-2222-2222-2222-222222222222',
    'senja-roastery',
    'Senja Roastery',
    '#1E293B',
    '#D97706',
    'senjaroastery',
    'small_medium_large'
) ON CONFLICT (slug) DO NOTHING;

-- Subscription for Tenant 1
INSERT INTO subscriptions (tenant_id, plan_code, price_per_branch, branch_limit, status)
VALUES ('11111111-1111-1111-1111-111111111111', 'bisnis', 599000, 5, 'active')
ON CONFLICT DO NOTHING;

-- Branches for Kopi Botani Nusantara
INSERT INTO branches (id, tenant_id, slug, name, city, address, phone, opening_hours) VALUES
    ('11111111-0001-0001-0001-111111111111', '11111111-1111-1111-1111-111111111111', 'kemang', 'Kopi Botani Kemang', 'Jakarta Selatan', 'Jl. Kemang Raya No. 48, Jakarta Selatan', '021-7192834', '07:00 - 22:00'),
    ('11111111-0002-0002-0002-111111111111', '11111111-1111-1111-1111-111111111111', 'canggu', 'Kopi Botani Canggu', 'Badung, Bali', 'Jl. Pantai Batu Bolong No. 88, Canggu', '0361-844512', '07:00 - 23:00'),
    ('11111111-0003-0003-0003-111111111111', '11111111-1111-1111-1111-111111111111', 'dago',   'Kopi Botani Dago',   'Bandung', 'Jl. Ir. H. Juanda No. 120, Dago, Bandung', '022-2501920', '08:00 - 22:00')
ON CONFLICT (tenant_id, slug) DO NOTHING;

-- Branch for Tenant 2 (isolation check)
INSERT INTO branches (id, tenant_id, slug, name, city, address, phone, opening_hours) VALUES
    ('22222222-0001-0001-0001-222222222222', '22222222-2222-2222-2222-222222222222', 'menteng', 'Senja Menteng', 'Jakarta Pusat', 'Jl. Cikini Raya No. 12, Menteng', '021-3142001', '08:00 - 21:00')
ON CONFLICT (tenant_id, slug) DO NOTHING;
