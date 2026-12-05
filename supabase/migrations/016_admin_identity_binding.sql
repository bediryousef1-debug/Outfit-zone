-- 016_admin_identity_binding.sql
-- Prefer immutable Supabase Auth user IDs; use email only for unlinked legacy admin rows.
BEGIN;

-- Bind legacy email-only admin entries to their matching Supabase Auth identity.
UPDATE public.admin_users AS au
SET user_id = u.id
FROM auth.users AS u
WHERE au.user_id IS NULL
  AND lower(au.email) = lower(u.email);

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users AS au
    WHERE
      (au.user_id IS NOT NULL AND au.user_id = auth.uid())
      OR
      (
        au.user_id IS NULL
        AND lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      )
  );
$function$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

COMMIT;
