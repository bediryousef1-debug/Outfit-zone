-- Orders can only be created through the Express API.
--
-- create_guest_order was executable by anon. The publishable key ships in the
-- browser by design, so anyone could call the RPC straight against the Supabase
-- REST endpoint and create an order (and decrement stock) without touching the
-- site: no phone validation, no coupon re-check, no rate limit.
--
-- The Express server calls this function with the service-role key, so only the
-- service role needs EXECUTE. This supersedes the note in
-- 010_harden_function_permissions.sql that deliberately kept the anon grant.

BEGIN;

REVOKE ALL ON FUNCTION public.create_guest_order(text, text, text, text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_guest_order(text, text, text, text, text, text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public.create_guest_order(text, text, text, text, text, text, jsonb) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_order(text, text, text, text, text, text, jsonb) TO service_role;

COMMIT;
