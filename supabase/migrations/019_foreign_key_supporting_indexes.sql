-- 019_foreign_key_supporting_indexes.sql
-- Add indexes for foreign keys flagged by the live Supabase performance advisor.
BEGIN;

CREATE INDEX IF NOT EXISTS idx_order_items_order_id
  ON public.order_items(order_id);

CREATE INDEX IF NOT EXISTS idx_order_items_product_id
  ON public.order_items(product_id);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id
  ON public.order_status_history(order_id);

CREATE INDEX IF NOT EXISTS idx_product_images_product_id
  ON public.product_images(product_id);

CREATE INDEX IF NOT EXISTS idx_products_category_id
  ON public.products(category_id);

COMMIT;
