-- 011_security_definer_search_path.sql
-- Tighten the execution context of existing public SECURITY DEFINER RPCs.
-- Additive only; does not modify or delete production data.
BEGIN;

ALTER FUNCTION public.is_admin()
  SET search_path = pg_catalog, public;

-- These two RPCs are intentionally public because they implement guest checkout
-- and token-protected receipt lookup. Keep their explicit role grants after
-- removing the implicit PUBLIC grant.
ALTER FUNCTION public.create_guest_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) SET search_path = pg_catalog, public, pg_temp;

ALTER FUNCTION public.get_guest_order_receipt(TEXT, TEXT)
  SET search_path = pg_catalog, public, pg_temp;

-- Also harden the other SECURITY DEFINER functions present in the migration history.
ALTER FUNCTION public.admin_save_product(JSONB, JSONB, JSONB)
  SET search_path = pg_catalog, public, pg_temp;

ALTER FUNCTION public.admin_set_order_status(UUID, TEXT)
  SET search_path = pg_catalog, public, pg_temp;

ALTER FUNCTION public.generate_order_number()
  SET search_path = pg_catalog, public, pg_temp;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.create_guest_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_guest_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_guest_order_receipt(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_guest_order_receipt(TEXT, TEXT)
  TO anon, authenticated, service_role;

COMMIT;
