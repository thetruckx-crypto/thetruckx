-- Migration: 20261130000033_prevent_cross_role_duplicate_mobile_email.sql
-- Description: Enforce cross-role uniqueness of normalized 10-digit mobile numbers and lowercase emails
-- across client_companies, client_users, vendor_companies, vendor_users, and drivers.

CREATE OR REPLACE FUNCTION public.normalize_truckx_phone(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_digits TEXT;
BEGIN
  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  IF length(v_digits) >= 10 THEN
    RETURN right(v_digits, 10);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.normalize_truckx_email(p_email TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_email TEXT;
BEGIN
  v_email := lower(trim(coalesce(p_email, '')));
  IF v_email = '' THEN
    RETURN NULL;
  END IF;
  RETURN v_email;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_unique_identity_across_roles()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row JSONB := to_jsonb(NEW);
  v_id TEXT := coalesce(v_row->>'id', '');
  v_phone TEXT;
  v_email TEXT;
  v_own_client_id TEXT := coalesce(v_row->>'client_company_id', v_row->>'client_id', '');
  v_own_vendor_id TEXT := coalesce(v_row->>'vendor_id', '');
  v_conflict_role TEXT := NULL;
BEGIN
  IF TG_TABLE_NAME = 'client_companies' THEN
    v_phone := public.normalize_truckx_phone(v_row->>'company_phone');
    v_email := public.normalize_truckx_email(v_row->>'company_email');
  ELSIF TG_TABLE_NAME = 'client_users' THEN
    v_phone := public.normalize_truckx_phone(v_row->>'mobile');
    v_email := public.normalize_truckx_email(v_row->>'email');
  ELSIF TG_TABLE_NAME = 'vendor_companies' THEN
    v_phone := public.normalize_truckx_phone(coalesce(v_row->>'contact_phone', v_row->>'phone'));
    v_email := public.normalize_truckx_email(coalesce(v_row->>'email', v_row->>'contact_email'));
  ELSIF TG_TABLE_NAME = 'vendor_users' THEN
    v_phone := public.normalize_truckx_phone(v_row->>'mobile');
    v_email := public.normalize_truckx_email(v_row->>'email');
  ELSIF TG_TABLE_NAME = 'drivers' THEN
    v_phone := public.normalize_truckx_phone(v_row->>'mobile');
    v_email := public.normalize_truckx_email(v_row->>'email');
  END IF;

  -- 1. Check normalized mobile uniqueness across all roles
  IF v_phone IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.client_companies c
      WHERE public.normalize_truckx_phone(c.company_phone) = v_phone
        AND NOT (TG_TABLE_NAME = 'client_companies' AND c.id::text = v_id)
        AND NOT (TG_TABLE_NAME = 'client_users' AND c.id::text = v_own_client_id)
    ) OR EXISTS (
      SELECT 1 FROM public.client_users cu
      WHERE public.normalize_truckx_phone(cu.mobile) = v_phone
        AND NOT (TG_TABLE_NAME = 'client_users' AND cu.id::text = v_id)
        AND NOT (TG_TABLE_NAME = 'client_companies' AND (cu.client_company_id::text = v_id OR cu.client_id::text = v_id))
    ) THEN
      v_conflict_role := 'Client';
    ELSIF EXISTS (
      SELECT 1 FROM public.vendor_companies vc
      WHERE public.normalize_truckx_phone(coalesce(to_jsonb(vc)->>'contact_phone', to_jsonb(vc)->>'phone')) = v_phone
        AND NOT (TG_TABLE_NAME = 'vendor_companies' AND vc.id::text = v_id)
        AND NOT (TG_TABLE_NAME = 'vendor_users' AND vc.id::text = v_own_vendor_id)
    ) OR EXISTS (
      SELECT 1 FROM public.vendor_users vu
      WHERE public.normalize_truckx_phone(vu.mobile) = v_phone
        AND NOT (TG_TABLE_NAME = 'vendor_users' AND vu.id::text = v_id)
        AND NOT (TG_TABLE_NAME = 'vendor_companies' AND vu.vendor_id::text = v_id)
    ) THEN
      v_conflict_role := 'Vendor';
    ELSIF EXISTS (
      SELECT 1 FROM public.drivers d
      WHERE public.normalize_truckx_phone(d.mobile) = v_phone
        AND NOT (TG_TABLE_NAME = 'drivers' AND d.id::text = v_id)
    ) THEN
      v_conflict_role := 'Driver';
    END IF;

    IF v_conflict_role IS NOT NULL THEN
      RAISE EXCEPTION 'This mobile number (+91 %) is already registered as a %. Please login or use a different mobile number.', v_phone, v_conflict_role
        USING ERRCODE = '23505';
    END IF;
  END IF;

  -- 2. Check normalized email uniqueness across all roles
  IF v_email IS NOT NULL THEN
    v_conflict_role := NULL;

    IF EXISTS (
      SELECT 1 FROM public.client_companies c
      WHERE public.normalize_truckx_email(c.company_email) = v_email
        AND NOT (TG_TABLE_NAME = 'client_companies' AND c.id::text = v_id)
        AND NOT (TG_TABLE_NAME = 'client_users' AND c.id::text = v_own_client_id)
    ) OR EXISTS (
      SELECT 1 FROM public.client_users cu
      WHERE public.normalize_truckx_email(cu.email) = v_email
        AND NOT (TG_TABLE_NAME = 'client_users' AND cu.id::text = v_id)
        AND NOT (TG_TABLE_NAME = 'client_companies' AND (cu.client_company_id::text = v_id OR cu.client_id::text = v_id))
    ) THEN
      v_conflict_role := 'Client';
    ELSIF EXISTS (
      SELECT 1 FROM public.vendor_companies vc
      WHERE public.normalize_truckx_email(coalesce(to_jsonb(vc)->>'email', to_jsonb(vc)->>'contact_email')) = v_email
        AND NOT (TG_TABLE_NAME = 'vendor_companies' AND vc.id::text = v_id)
        AND NOT (TG_TABLE_NAME = 'vendor_users' AND vc.id::text = v_own_vendor_id)
    ) OR EXISTS (
      SELECT 1 FROM public.vendor_users vu
      WHERE public.normalize_truckx_email(vu.email) = v_email
        AND NOT (TG_TABLE_NAME = 'vendor_users' AND vu.id::text = v_id)
        AND NOT (TG_TABLE_NAME = 'vendor_companies' AND vu.vendor_id::text = v_id)
    ) THEN
      v_conflict_role := 'Vendor';
    ELSIF EXISTS (
      SELECT 1 FROM public.drivers d
      WHERE public.normalize_truckx_email(d.email) = v_email
        AND NOT (TG_TABLE_NAME = 'drivers' AND d.id::text = v_id)
    ) THEN
      v_conflict_role := 'Driver';
    END IF;

    IF v_conflict_role IS NOT NULL THEN
      RAISE EXCEPTION 'This email address (%) is already registered as a %. Please login or use a different email.', v_email, v_conflict_role
        USING ERRCODE = '23505';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_unique_identity_client_companies ON public.client_companies;
CREATE TRIGGER trg_unique_identity_client_companies
  BEFORE INSERT OR UPDATE ON public.client_companies
  FOR EACH ROW EXECUTE FUNCTION public.enforce_unique_identity_across_roles();

DROP TRIGGER IF EXISTS trg_unique_identity_client_users ON public.client_users;
CREATE TRIGGER trg_unique_identity_client_users
  BEFORE INSERT OR UPDATE ON public.client_users
  FOR EACH ROW EXECUTE FUNCTION public.enforce_unique_identity_across_roles();

DROP TRIGGER IF EXISTS trg_unique_identity_vendor_companies ON public.vendor_companies;
CREATE TRIGGER trg_unique_identity_vendor_companies
  BEFORE INSERT OR UPDATE ON public.vendor_companies
  FOR EACH ROW EXECUTE FUNCTION public.enforce_unique_identity_across_roles();

DROP TRIGGER IF EXISTS trg_unique_identity_vendor_users ON public.vendor_users;
CREATE TRIGGER trg_unique_identity_vendor_users
  BEFORE INSERT OR UPDATE ON public.vendor_users
  FOR EACH ROW EXECUTE FUNCTION public.enforce_unique_identity_across_roles();

DROP TRIGGER IF EXISTS trg_unique_identity_drivers ON public.drivers;
CREATE TRIGGER trg_unique_identity_drivers
  BEFORE INSERT OR UPDATE ON public.drivers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_unique_identity_across_roles();
