-- 020_post_deployment_access_lockdown.sql
-- Apply only after the matching server release is live and smoke-tested.
BEGIN;

-- Disable the legacy guest checkout RPC after the server has switched to create_guest_order_atomic().
REVOKE ALL ON FUNCTION public.create_guest_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) FROM PUBLIC, anon, authenticated, service_role;

-- Public comments/reviews must use the validated, rate-limited server API.
REVOKE INSERT ON TABLE public.product_comments FROM anon;
REVOKE INSERT ON TABLE public.product_reviews FROM anon;
DROP POLICY IF EXISTS "Customers can submit product comments" ON public.product_comments;
DROP POLICY IF EXISTS "Customers can submit product reviews" ON public.product_reviews;

-- Product and editorial uploads must use the authenticated server-side WebP validator.
DROP POLICY IF EXISTS "Admins can upload site images" ON storage.objects;

COMMIT;
