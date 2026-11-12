-- ==============================================================================
-- THE TRUCKX - Fix OTP Verifications Permissions & Client Strict Approval Check
-- 1. Fixes "permission denied for table otp_verifications" for anon & authenticated roles
-- 2. Grants permissions and RLS policies on otp_verifications and auth_audit_log
-- 3. Updates check_client_account_status to enforce strict company status = 'APPROVED'
-- ==============================================================================

-- 1. Grant table permissions on otp_verifications
GRANT ALL ON TABLE public.otp_verifications TO anon, authenticated, service_role;
ALTER TABLE public.otp_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_anon_otp_all" ON public.otp_verifications;
DROP POLICY IF EXISTS "otp_server_only" ON public.otp_verifications;
DROP POLICY IF EXISTS "otp_allow_phone_verification" ON public.otp_verifications;

CREATE POLICY "allow_anon_otp_all" ON public.otp_verifications
  FOR ALL
  TO anon, authenticated, service_role
  USING (true)
  WITH CHECK (true);

-- 2. Grant table permissions on auth_audit_log
GRANT ALL ON TABLE public.auth_audit_log TO anon, authenticated, service_role;
ALTER TABLE public.auth_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_anon_audit_log_all" ON public.auth_audit_log;
CREATE POLICY "allow_anon_audit_log_all" ON public.auth_audit_log
  FOR ALL
  TO anon, authenticated, service_role
  USING (true)
  WITH CHECK (true);

-- 3. Update check_client_account_status to prevent auto-approval or 'ACTIVE' leak
CREATE OR REPLACE FUNCTION public.check_client_account_status(p_mobile TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_clean_phone TEXT;
  v_user RECORD;
  v_company RECORD;
  v_status TEXT;
BEGIN
  v_clean_phone := right(regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g'), 10);
  IF length(v_clean_phone) <> 10 THEN
    RETURN jsonb_build_object('status', 'INVALID_PHONE');
  END IF;

  -- 1. Check if user exists under CLIENT role
  SELECT * INTO v_user
    FROM public.client_users
   WHERE mobile = v_clean_phone
   LIMIT 1;

  IF v_user.id IS NOT NULL THEN
    SELECT * INTO v_company
      FROM public.client_companies
     WHERE id = v_user.client_company_id OR id = v_user.client_id;

    -- Company status strictly governs client dashboard access
    IF v_company.id IS NOT NULL THEN
      IF v_company.status = 'APPROVED' THEN
        v_status := 'APPROVED';
      ELSIF v_company.status = 'REJECTED' THEN
        v_status := 'REJECTED';
      ELSIF v_company.status = 'CORRECTIONS_REQUESTED' THEN
        v_status := 'CORRECTIONS_REQUESTED';
      ELSE
        v_status := 'PENDING_APPROVAL';
      END IF;
    ELSE
      v_status := 'PENDING_APPROVAL';
    END IF;

    RETURN jsonb_build_object(
      'status', v_status,
      'company_id', v_company.id,
      'company_name', v_company.company_name,
      'client_code', v_company.client_code,
      'full_name', v_user.full_name,
      'email', v_user.email,
      'mobile', v_user.mobile,
      'rejection_reason', v_company.rejection_reason,
      'correction_notes', v_company.correction_notes,
      'submitted_at', coalesce(v_company.submitted_at, v_company.created_at)
    );
  END IF;

  -- 2. Check if user exists under another role (VENDOR or DRIVER)
  IF to_regclass('public.vendor_users') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.vendor_users
      WHERE mobile = v_clean_phone AND status <> 'DEACTIVATED'
    ) THEN
      RETURN jsonb_build_object(
        'status', 'ROLE_CONFLICT',
        'previous_role', 'VENDOR',
        'message', 'Registered as VENDOR'
      );
    END IF;
  END IF;

  IF to_regclass('public.drivers') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.drivers
      WHERE (mobile = v_clean_phone OR phone = v_clean_phone)
        AND status <> 'DEACTIVATED'
    ) THEN
      RETURN jsonb_build_object(
        'status', 'ROLE_CONFLICT',
        'previous_role', 'DRIVER',
        'message', 'Registered as DRIVER'
      );
    END IF;
  END IF;

  RETURN jsonb_build_object('status', 'NEW_USER');
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_client_account_status(TEXT) TO anon, authenticated, service_role;

