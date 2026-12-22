-- ============================================================================
-- Outfit Zone
-- 017_order_discount_columns.sql
--
-- The checkout has always applied a coupon and the "buy two pairs" offer to the
-- total it shows, and the server has always tried to write both onto the order
-- afterwards, but the orders table had no columns for them, so that write failed
-- silently and every stored order kept the undiscounted total.
--
-- These are the columns the order code already writes.
-- ============================================================================

BEGIN;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coupon_code TEXT,
  ADD COLUMN IF NOT EXISTS order_source TEXT;

COMMENT ON COLUMN public.orders.discount_amount IS
  'Total taken off the order by the coupon and the buy-two-pairs offer, in EGP.';
COMMENT ON COLUMN public.orders.coupon_code IS
  'The coupon the customer used, upper-cased, or NULL.';

COMMIT;
