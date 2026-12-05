-- 020_post_deployment_access_lockdown.sql
-- Apply only after the matching server release is live and smoke-tested.
BEGIN;

-- Disable the legacy guest checkout RPC after the server has switched to create_guest_order_atomic().
REVOKE ALL ON FUNCTION public.create_guest_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) FROM PUBLIC, anon, authenticated, service_role;

-- Receipt access is proxied through the rate-limited server endpoint after deployment.
REVOKE ALL ON FUNCTION public.get_guest_order_receipt(TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_guest_order_receipt(TEXT, TEXT)
  TO service_role;

-- Public comments/reviews must use the validated, rate-limited server API.
REVOKE INSERT ON TABLE public.product_comments FROM anon;
REVOKE INSERT ON TABLE public.product_reviews FROM anon;
DROP POLICY IF EXISTS "Customers can submit product comments" ON public.product_comments;
DROP POLICY IF EXISTS "Customers can submit product reviews" ON public.product_reviews;

COMMIT;
