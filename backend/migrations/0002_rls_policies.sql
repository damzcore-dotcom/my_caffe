-- ============================================================================
-- Migration 0002: PostgreSQL Row-Level Security (RLS) for Multi-Tenant Isolation
-- Usage per request transaction:
--   SET LOCAL app.current_tenant_id = '<tenant-uuid>';
--   (Optional super admin bypass: SET LOCAL app.is_super_admin = 'true';)
-- ============================================================================

CREATE OR REPLACE FUNCTION app_current_tenant_id() RETURNS UUID AS $$
    SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::UUID;
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION app_is_super_admin() RETURNS BOOLEAN AS $$
    SELECT COALESCE(current_setting('app.is_super_admin', true), 'false') = 'true';
$$ LANGUAGE SQL STABLE;

-- Helper macro via DO block to enable & force RLS on every tenant-scoped table
DO $$
DECLARE
    tbl TEXT;
    tenant_tables TEXT[] := ARRAY[
        'subscriptions',
        'branches',
        'users',
        'tables',
        'table_sessions',
        'bookings',
        'menus',
        'variants',
        'branch_menu_overrides',
        'ingredients',
        'recipes',
        'stock_movements',
        'promos',
        'shifts',
        'orders',
        'order_items',
        'payments',
        'audit_logs'
    ];
BEGIN
    FOREACH tbl IN ARRAY tenant_tables LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);

        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);
        EXECUTE format(
            'CREATE POLICY tenant_isolation_policy ON %I
             USING (app_is_super_admin() OR tenant_id = app_current_tenant_id())
             WITH CHECK (app_is_super_admin() OR tenant_id = app_current_tenant_id());',
            tbl
        );
    END LOOP;
END $$;

-- Tenants table itself: a tenant can only read its own row; super admin can read all
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenants_self_isolation ON tenants;
CREATE POLICY tenants_self_isolation ON tenants
    USING (app_is_super_admin() OR id = app_current_tenant_id())
    WITH CHECK (app_is_super_admin() OR id = app_current_tenant_id());
