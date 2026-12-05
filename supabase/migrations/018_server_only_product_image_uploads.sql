-- 018_server_only_product_image_uploads.sql
-- Product and editorial images are uploaded only through the authenticated server-side WebP validator.
BEGIN;

DROP POLICY IF EXISTS "Admins can upload site images" ON storage.objects;
DROP POLICY IF EXISTS "Admins can update site images" ON storage.objects;

-- Keep public SELECT for the storefront and admin DELETE for existing cleanup workflows.
-- UPDATE is removed as well so upsert cannot bypass the server-side validator.
-- The server uses the service_role key after validating actual WebP bytes and dimensions.

COMMIT;
