-- 014_product_image_storage_constraints.sql
-- Keep the existing public-read storefront bucket while restricting writes to small WebP images.
BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  TRUE,
  1048576,
  ARRAY['image/webp']::TEXT[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = TRUE,
  file_size_limit = 1048576,
  allowed_mime_types = ARRAY['image/webp']::TEXT[];

-- Existing RLS policies intentionally remain unchanged:
-- public SELECT is needed for storefront product images;
-- authenticated INSERT/DELETE require public.is_admin();
-- no public UPDATE/INSERT/DELETE grants are introduced.

COMMIT;
