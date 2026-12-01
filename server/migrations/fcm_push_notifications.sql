-- ============================================================================
-- THE TRUCKX — FCM Push Notifications Schema
-- Tables: notifications, user_device_tokens, notification_delivery_logs
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_device_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  user_role TEXT NOT NULL CHECK (user_role IN ('CLIENT', 'VENDOR', 'DRIVER', 'ADMIN')),
  push_token TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL DEFAULT 'android',
  is_active BOOLEAN NOT NULL DEFAULT true,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_device_tokens_user_role
  ON public.user_device_tokens (user_id, user_role)
  WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  user_role TEXT NOT NULL CHECK (user_role IN ('CLIENT', 'VENDOR', 'DRIVER', 'ADMIN')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  notification_type TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  related_entity_type TEXT,
  related_entity_id TEXT,
  deep_link TEXT,
  event_key TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  delivery_status TEXT NOT NULL DEFAULT 'PENDING',
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_role_created
  ON public.notifications (user_id, user_role, created_at DESC)
  WHERE is_deleted = false;

CREATE INDEX IF NOT EXISTS idx_notifications_event_key
  ON public.notifications (event_key)
  WHERE event_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.notification_delivery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID REFERENCES public.notifications(id) ON DELETE SET NULL,
  user_id TEXT,
  user_role TEXT,
  device_token_snippet TEXT,
  status TEXT NOT NULL CHECK (status IN ('SENT', 'FAILED', 'SKIPPED_NO_TOKEN', 'SUPPRESSED_DUPLICATE', 'TOKEN_INVALIDATED')),
  fcm_message_id TEXT,
  error_code TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_delivery_logs_created
  ON public.notification_delivery_logs (created_at DESC);
