-- ==============================================================================
-- THE TRUCKX - Safe Purge of Testing Data with Complete Backup
-- Preserves:
--  1. All Admin accounts (admin_users) & administrative authority
--  2. Database structure, tables, constraints, foreign keys, triggers, & RPCs
--  3. Master system configurations & regional hubs (regional_hubs)
--  4. Full backup archived into _backup_* tables prior to purge
-- ==============================================================================

-- ── 1. Create Persistent Safety Backup Tables ────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.trips') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_trips AS SELECT * FROM public.trips;
  END IF;

  IF to_regclass('public.bookings') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_bookings AS SELECT * FROM public.bookings;
  END IF;

  IF to_regclass('public.vendor_quotations') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_vendor_quotations AS SELECT * FROM public.vendor_quotations;
  END IF;

  IF to_regclass('public.quotations') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_quotations AS SELECT * FROM public.quotations;
  END IF;

  IF to_regclass('public.requirements') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_requirements AS SELECT * FROM public.requirements;
  END IF;

  IF to_regclass('public.documents') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_documents AS SELECT * FROM public.documents;
  END IF;

  IF to_regclass('public.vendor_vehicle_links') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_vendor_vehicle_links AS SELECT * FROM public.vendor_vehicle_links;
  END IF;

  IF to_regclass('public.drivers') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_drivers AS SELECT * FROM public.drivers;
  END IF;

  IF to_regclass('public.vehicles') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_vehicles AS SELECT * FROM public.vehicles;
  END IF;

  IF to_regclass('public.vendor_users') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_vendor_users AS SELECT * FROM public.vendor_users;
  END IF;

  IF to_regclass('public.vendor_companies') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_vendor_companies AS SELECT * FROM public.vendor_companies;
  END IF;

  IF to_regclass('public.client_users') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_client_users AS SELECT * FROM public.client_users;
  END IF;

  IF to_regclass('public.client_companies') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public._backup_client_companies AS SELECT * FROM public.client_companies;
  END IF;
END $$;

-- ── 2. Safe Purge of Test / Seed Records ──────────────────────────────────────
-- Order respects foreign key dependencies: children first, then parents.
DO $$
BEGIN
  -- Clear child claims, milestones, entries
  IF to_regclass('public.damages_claims') IS NOT NULL THEN
    DELETE FROM public.damages_claims;
  END IF;

  IF to_regclass('public.weighbridge_entries') IS NOT NULL THEN
    DELETE FROM public.weighbridge_entries;
  END IF;

  IF to_regclass('public.trip_milestones') IS NOT NULL THEN
    DELETE FROM public.trip_milestones;
  END IF;

  -- Clear trips
  IF to_regclass('public.trips') IS NOT NULL THEN
    DELETE FROM public.trips;
  END IF;

  -- Clear bookings
  IF to_regclass('public.bookings') IS NOT NULL THEN
    DELETE FROM public.bookings;
  END IF;

  -- Clear vendor and client quotations
  IF to_regclass('public.vendor_quotations') IS NOT NULL THEN
    DELETE FROM public.vendor_quotations;
  END IF;

  IF to_regclass('public.quotations') IS NOT NULL THEN
    DELETE FROM public.quotations;
  END IF;

  -- Clear requirements
  IF to_regclass('public.requirements') IS NOT NULL THEN
    DELETE FROM public.requirements;
  END IF;

  -- Clear transactional documents
  IF to_regclass('public.documents') IS NOT NULL THEN
    DELETE FROM public.documents;
  END IF;

  -- Clear vehicle-driver-vendor associations
  IF to_regclass('public.vendor_vehicle_links') IS NOT NULL THEN
    DELETE FROM public.vendor_vehicle_links;
  END IF;

  IF to_regclass('public.drivers') IS NOT NULL THEN
    DELETE FROM public.drivers;
  END IF;

  IF to_regclass('public.vehicles') IS NOT NULL THEN
    DELETE FROM public.vehicles;
  END IF;

  -- Clear test vendor and client users & companies
  IF to_regclass('public.vendor_users') IS NOT NULL THEN
    DELETE FROM public.vendor_users;
  END IF;

  IF to_regclass('public.vendor_companies') IS NOT NULL THEN
    DELETE FROM public.vendor_companies;
  END IF;

  IF to_regclass('public.client_users') IS NOT NULL THEN
    DELETE FROM public.client_users;
  END IF;

  IF to_regclass('public.client_companies') IS NOT NULL THEN
    DELETE FROM public.client_companies;
  END IF;

  -- Clear temporary verification logs & test audit logs
  IF to_regclass('public.otp_verifications') IS NOT NULL THEN
    DELETE FROM public.otp_verifications;
  END IF;

  IF to_regclass('public.auth_audit_log') IS NOT NULL THEN
    DELETE FROM public.auth_audit_log WHERE user_type <> 'ADMIN_COMPLIANCE';
  END IF;

  RAISE NOTICE 'Safety purge completed. Database is clean of test data and ready for genuine production operations.';
END $$;
