-- 017_close_direct_public_table_access.sql
-- Route coupon validation, analytics, and abandoned-checkout writes through rate-limited server APIs.
BEGIN;

-- Coupon definitions are never read directly by storefront clients.
DROP POLICY IF EXISTS "Public read active coupons" ON public.coupons;
REVOKE SELECT ON TABLE public.coupons FROM anon, authenticated;

-- Analytics and abandoned-checkout records are created only by server-side APIs.
DROP POLICY IF EXISTS "Public insert analytics events" ON public.analytics_events;
REVOKE INSERT ON TABLE public.analytics_events FROM anon, authenticated;

DROP POLICY IF EXISTS "Public insert checkouts" ON public.abandoned_checkouts;
REVOKE INSERT ON TABLE public.abandoned_checkouts FROM anon, authenticated;

COMMIT;
