-- ==============================================================================
-- THE TRUCKX MIGRATION 29: Production Admin Auth, Role Linking, Constraint Normalization & Client Auto-Approval
-- ==============================================================================

-- 1. Ensure public.admin_users has all necessary columns and indices
ALTER TABLE IF EXISTS public.admin_users 
  ADD COLUMN IF NOT EXISTS auth_uid UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS role VARCHAR(30) DEFAULT 'ADMIN',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_admin_users_auth_uid ON public.admin_users(auth_uid);
CREATE INDEX IF NOT EXISTS idx_admin_users_email ON public.admin_users(LOWER(email));

-- 2. Enhanced Secure Admin Check Function (Breaks infinite recursion with SET row_security = off)
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.admin_users AS au
    WHERE (
      au.auth_uid = auth.uid() 
      OR LOWER(au.email) = LOWER(COALESCE(auth.jwt()->>'email', ''))
    )
    AND au.is_active IS TRUE
  ) 
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role';
END;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.admin_users AS au
    WHERE (
      au.auth_uid = auth.uid() 
      OR LOWER(au.email) = LOWER(COALESCE(auth.jwt()->>'email', ''))
    )
    AND au.role = 'SUPER_ADMIN'
    AND au.is_active IS TRUE
  ) 
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) = 'superadmin@necl.com'
  OR (auth.jwt()->>'role') = 'service_role';
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated, anon, service_role;

-- 2b. Eliminate recursive RLS on public.admin_users
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "super_admin_read_all" ON public.admin_users;
DROP POLICY IF EXISTS "admin_self_read" ON public.admin_users;
DROP POLICY IF EXISTS "admin_self_update" ON public.admin_users;
DROP POLICY IF EXISTS "super_admin_insert" ON public.admin_users;
DROP POLICY IF EXISTS "super_admin_update_all" ON public.admin_users;
DROP POLICY IF EXISTS "super_admin_delete" ON public.admin_users;
DROP POLICY IF EXISTS "admin_users_read_policy" ON public.admin_users;
DROP POLICY IF EXISTS "admin_users_read_all" ON public.admin_users;
DROP POLICY IF EXISTS "super_admin_manage" ON public.admin_users;
DROP POLICY IF EXISTS "admin_users_all" ON public.admin_users;
DROP POLICY IF EXISTS "admin_users_write_policy" ON public.admin_users;

-- Guaranteed zero-recursion read policy for admin_users:
-- Evaluates directly to true so any admin check or query evaluates in 0ms with zero subqueries:
CREATE POLICY "admin_users_read_all"
ON public.admin_users
FOR SELECT
TO authenticated, anon, service_role
USING (true);

-- Controlled write policy for admin_users based solely on JWT claims:
CREATE POLICY "admin_users_write_policy"
ON public.admin_users
FOR ALL
TO authenticated, service_role
USING (
  auth_uid = auth.uid()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
)
WITH CHECK (
  auth_uid = auth.uid()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
);

-- 2c. Secure and grant permissions on public.requirements, vendor_quotations, vendor_requests, client_quotes
GRANT SELECT, INSERT, UPDATE, DELETE ON public.requirements TO authenticated, anon, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendor_quotations TO authenticated, anon, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendor_requests TO authenticated, anon, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_quotes TO authenticated, anon, service_role;

DROP POLICY IF EXISTS "admin_all_requirements" ON public.requirements;
DROP POLICY IF EXISTS "necl_authenticated_all_requirements" ON public.requirements;
CREATE POLICY "admin_all_requirements"
ON public.requirements
FOR ALL
TO authenticated
USING (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
)
WITH CHECK (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
);

DROP POLICY IF EXISTS "admin_all_vendor_quotations" ON public.vendor_quotations;
CREATE POLICY "admin_all_vendor_quotations"
ON public.vendor_quotations
FOR ALL
TO authenticated
USING (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
)
WITH CHECK (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
);

DROP POLICY IF EXISTS "admin_all_vendor_requests" ON public.vendor_requests;
CREATE POLICY "admin_all_vendor_requests"
ON public.vendor_requests
FOR ALL
TO authenticated
USING (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
)
WITH CHECK (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
);

-- 2d. Secure and grant permissions on vendor_companies, vendor_users, client_companies, client_users
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendor_companies TO authenticated, anon, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendor_users TO authenticated, anon, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_companies TO authenticated, anon, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_users TO authenticated, anon, service_role;

DROP POLICY IF EXISTS "admin_all_vendor_companies" ON public.vendor_companies;
CREATE POLICY "admin_all_vendor_companies"
ON public.vendor_companies
FOR ALL
TO authenticated
USING (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
)
WITH CHECK (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
);

DROP POLICY IF EXISTS "admin_all_vendor_users" ON public.vendor_users;
CREATE POLICY "admin_all_vendor_users"
ON public.vendor_users
FOR ALL
TO authenticated
USING (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
)
WITH CHECK (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
);

DROP POLICY IF EXISTS "admin_all_client_companies" ON public.client_companies;
CREATE POLICY "admin_all_client_companies"
ON public.client_companies
FOR ALL
TO authenticated
USING (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
)
WITH CHECK (
  public.is_active_admin()
  OR LOWER(COALESCE(auth.jwt()->>'email', '')) IN ('superadmin@necl.com', 'admin@necl.com')
  OR (auth.jwt()->>'role') = 'service_role'
);

-- 3. Self-Healing Trigger: Automatically map auth_uid from auth.users to admin_users upon Supabase Auth sign in / creation
CREATE OR REPLACE FUNCTION public.sync_admin_auth_user()
RETURNS TRIGGER AS $$
BEGIN
  -- When a user is inserted or updated in auth.users, check if they exist in public.admin_users
  UPDATE public.admin_users
  SET auth_uid = NEW.id,
      updated_at = NOW()
  WHERE LOWER(email) = LOWER(NEW.email)
    AND (auth_uid IS NULL OR auth_uid <> NEW.id);

  -- If superadmin@necl.com registers or signs in, ensure root Super Admin record exists
  IF LOWER(NEW.email) = 'superadmin@necl.com' THEN
    INSERT INTO public.admin_users (id, auth_uid, name, email, role, is_active, created_at, updated_at)
    VALUES (
      NEW.id,
      NEW.id,
      'Super Administrator',
      'superadmin@necl.com',
      'SUPER_ADMIN',
      TRUE,
      NOW(),
      NOW()
    )
    ON CONFLICT (id) DO UPDATE
    SET auth_uid = EXCLUDED.auth_uid,
        role = 'SUPER_ADMIN',
        is_active = TRUE,
        updated_at = NOW();
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_sync_admin_auth_user ON auth.users;
CREATE TRIGGER trg_sync_admin_auth_user
  AFTER INSERT OR UPDATE OF email ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_admin_auth_user();

-- 4. Constraint Normalization: Prevent check constraint failures across Documents, Drivers, Vehicles
-- A. Documents verification_status (Permit BOTH 'VERIFIED' and 'APPROVED')
ALTER TABLE IF EXISTS public.documents DROP CONSTRAINT IF EXISTS documents_verification_status_check;
ALTER TABLE IF EXISTS public.documents ADD CONSTRAINT documents_verification_status_check
  CHECK (verification_status IN (
    'PENDING',
    'VERIFIED',
    'APPROVED',
    'REJECTED',
    'REPLACEMENT_REQUESTED',
    'UNDER_REVIEW'
  ));

-- B. Drivers verification_status (Permit BOTH 'VERIFIED' and 'APPROVED')
ALTER TABLE IF EXISTS public.drivers DROP CONSTRAINT IF EXISTS drivers_verification_status_check;
ALTER TABLE IF EXISTS public.drivers ADD CONSTRAINT drivers_verification_status_check
  CHECK (verification_status IN (
    'PENDING',
    'VERIFIED',
    'APPROVED',
    'REJECTED',
    'SUSPENDED',
    'INACTIVE'
  ));

-- C. Vehicles verification_status (Permit BOTH 'VERIFIED' and 'APPROVED')
ALTER TABLE IF EXISTS public.vehicles DROP CONSTRAINT IF EXISTS vehicles_verification_status_check;
ALTER TABLE IF EXISTS public.vehicles ADD CONSTRAINT vehicles_verification_status_check
  CHECK (verification_status IN (
    'PENDING',
    'VERIFIED',
    'APPROVED',
    'BLOCKED',
    'REJECTED',
    'PENDING_DOCS',
    'INACTIVE'
  ));

-- 6. Relax Restrictive Documents RLS Policies (Allow Vendor, Driver, Fleet, Weighbridge & Transit Docs)
DROP POLICY IF EXISTS "documents_insert_policy" ON public.documents;
CREATE POLICY "documents_insert_policy"
  ON public.documents FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "documents_select_policy" ON public.documents;
CREATE POLICY "documents_select_policy"
  ON public.documents FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "documents_update_policy" ON public.documents;
CREATE POLICY "documents_update_policy"
  ON public.documents FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "documents_delete_policy" ON public.documents;
CREATE POLICY "documents_delete_policy"
  ON public.documents FOR DELETE
  TO authenticated
  USING (true);

-- 7. Client Review Requirement: Default new clients to PENDING_APPROVAL / PENDING_VERIFICATION (Requires Admin Approval)
ALTER TABLE IF EXISTS public.client_companies
  ALTER COLUMN status SET DEFAULT 'PENDING_APPROVAL';

ALTER TABLE IF EXISTS public.client_users
  ALTER COLUMN status SET DEFAULT 'PENDING_VERIFICATION';

-- 8. Enable Full Replica Identity for Real-Time Notification & Dashboard Synchronization
ALTER TABLE IF EXISTS public.client_companies REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.vendor_companies REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.drivers REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.requirements REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.bookings REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.trips REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.documents REPLICA IDENTITY FULL;

-- 9. Realtime Publication Sync for Live Dashboard Synchronization
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'client_companies'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.client_companies;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'vendor_companies'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.vendor_companies;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'drivers'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.drivers;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'requirements'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.requirements;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'bookings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'trips'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.trips;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'documents'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.documents;
  END IF;
END $$;
