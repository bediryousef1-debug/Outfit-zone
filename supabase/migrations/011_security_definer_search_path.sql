-- 011_security_definer_search_path.sql
-- Harden all exposed SECURITY DEFINER functions and remove unnecessary public execution grants.
BEGIN;

ALTER FUNCTION public.is_admin()
  SET search_path = pg_catalog, public;

ALTER FUNCTION public.create_guest_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) SET search_path = pg_catalog, public, pg_temp;

ALTER FUNCTION public.get_guest_order_receipt(TEXT, TEXT)
  SET search_path = pg_catalog, public, pg_temp;

ALTER FUNCTION public.admin_save_product(JSONB, JSONB, JSONB)
  SET search_path = pg_catalog, public, pg_temp;

ALTER FUNCTION public.admin_set_order_status(UUID, TEXT)
  SET search_path = pg_catalog, public, pg_temp;

ALTER FUNCTION public.generate_order_number()
  SET search_path = pg_catalog, public, pg_temp;

-- Trigger/event-trigger functions must not be callable as ordinary public RPCs.
ALTER FUNCTION public.rls_auto_enable()
  SET search_path = pg_catalog;

ALTER FUNCTION public.set_shipping_rate_updated_at()
  SET search_path = pg_catalog, public, pg_temp;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- Keep the legacy checkout RPC available during the coordinated application rollout.
-- Migration 020 revokes it after the new atomic checkout code is deployed.
REVOKE ALL ON FUNCTION public.create_guest_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_guest_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) TO anon, authenticated, service_role;

-- Receipt retrieval is intentionally public but returns full PII only for a valid receipt token.
REVOKE ALL ON FUNCTION public.get_guest_order_receipt(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_guest_order_receipt(TEXT, TEXT)
  TO anon, authenticated, service_role;

-- These functions contain their own is_admin() authorization checks.
REVOKE ALL ON FUNCTION public.admin_save_product(JSONB, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_product(JSONB, JSONB, JSONB)
  TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_order_status(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_order_status(UUID, TEXT)
  TO authenticated;

-- Order-number generation is an internal helper called by the atomic checkout function.
REVOKE ALL ON FUNCTION public.generate_order_number() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_shipping_rate_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_shipping_rate_updated_at() TO service_role;

COMMIT;
