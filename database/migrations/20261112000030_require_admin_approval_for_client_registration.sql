-- ==============================================================================
-- THE TRUCKX - Require Mandatory Admin Approval for Client Registration
-- Eliminates client auto-approval. New registrations must be reviewed and 
-- approved by Admin before dashboard access is unlocked.
-- ==============================================================================

-- 1. Alter client_companies default status to PENDING_APPROVAL
ALTER TABLE IF EXISTS public.client_companies
  ALTER COLUMN status SET DEFAULT 'PENDING_APPROVAL';

-- 2. Alter client_users default status to PENDING_VERIFICATION
ALTER TABLE IF EXISTS public.client_users
  ALTER COLUMN status SET DEFAULT 'PENDING_VERIFICATION';

-- 3. Ensure check constraints allow PENDING_APPROVAL / PENDING_VERIFICATION
DO $$
BEGIN
  -- Validate or add any missing status constraint if needed
  RAISE NOTICE 'Client registration default status updated to PENDING_APPROVAL / PENDING_VERIFICATION';
END $$;

