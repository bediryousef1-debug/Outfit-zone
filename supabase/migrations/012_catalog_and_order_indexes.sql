-- Catalogue and order list performance.
-- Additive only: indexes and one nullable column guard. No row is modified.

BEGIN;

-- The storefront grid is sorted by the admin-set position; older databases
-- created before that column existed get it here.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sort_order INTEGER;

-- Postgres does not index foreign keys automatically, so every nested select
-- (order items, product images) was scanning the child table.
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_product_images_product_id ON public.product_images(product_id);

-- product_variants(product_id) is already covered by the unique_product_color_size
-- index on (product_id, color, size), so it needs no separate index.

-- Storefront paging: filter on is_active, sort by position then newest.
CREATE INDEX IF NOT EXISTS idx_products_active_sort
  ON public.products(is_active, sort_order, created_at DESC);

-- Admin order list: newest first, optionally narrowed by status.
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created_at ON public.orders(status, created_at DESC);

COMMIT;
