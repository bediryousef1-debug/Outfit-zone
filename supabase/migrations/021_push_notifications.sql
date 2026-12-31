-- Desktop push notifications for new orders.
--
-- Two tables, both reachable only by the server's service-role key: the VAPID
-- keypair the push service is addressed with, and the browsers subscribed to
-- receive a notification. No row-level-security policy is added on purpose, and
-- the public anon key is revoked, so a visitor cannot read the private key or
-- list/add subscriptions.

CREATE TABLE IF NOT EXISTS public.push_config (
  id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'mailto:outfitzone.eg@gmail.com',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  admin_user_id UUID,
  user_agent TEXT,
  failure_count INTEGER NOT NULL DEFAULT 0,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  last_success_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_created_at
  ON public.push_subscriptions(created_at DESC);

ALTER TABLE public.push_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.push_config FROM anon, authenticated;
REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;

GRANT ALL ON public.push_config TO service_role;
GRANT ALL ON public.push_subscriptions TO service_role;
