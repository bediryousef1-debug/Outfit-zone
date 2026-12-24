-- ============================================================================
-- Outfit Zone
-- 019_quote_guest_order.sql
--
-- One authoritative answer to "what does this cart cost right now?", keyed on
-- variant id, so the cart, the drawer and the checkout never price a line from
-- a copy of the product they saved earlier.
--
-- Why this exists: the cart stored its own copy of each product and priced the
-- line from that copy. When a product is replaced or merged in the admin, the
-- variant keeps its id but the product behind it changes, so the cart showed
-- the old product's price while create_guest_order() charged the variant's real
-- product. The same thing happens to any cart held across a price change. This
-- function reads the variant, then the product behind it, then the effective
-- (sale-aware) price, so it always answers with what the order will charge.
--
-- Read-only: no writes, no stock movement, safe to call on every cart change.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.quote_guest_order(
  p_items JSONB,
  p_governorate TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_item JSONB;
  v_variant_id UUID;
  v_qty INT;
  v_variant RECORD;
  v_lines JSONB := '[]'::jsonb;
  v_errors TEXT[] := '{}';
  v_subtotal NUMERIC(10, 2) := 0;
  v_unit NUMERIC(10, 2);
  v_line NUMERIC(10, 2);
  v_shipping NUMERIC(10, 2);
BEGIN

  IF p_items IS NULL
     OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'errors', to_jsonb(ARRAY['OZ_EMPTY_CART']),
      'lines', '[]'::jsonb,
      'subtotal', 0,
      'shipping_fee', NULL,
      'total', NULL
    );
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP

    IF v_item->>'variant_id' IS NULL
       OR NOT (
         v_item->>'variant_id'
         ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       ) THEN
      v_errors := array_append(v_errors, 'OZ_INVALID_VARIANT_ID');
      CONTINUE;
    END IF;

    v_variant_id := (v_item->>'variant_id')::UUID;
    v_qty := COALESCE((v_item->>'quantity')::INT, 0);

    IF v_qty <= 0 THEN
      v_errors := array_append(v_errors, 'OZ_INVALID_QUANTITY');
      CONTINUE;
    END IF;

    SELECT
      pv.id AS variant_id,
      pv.product_id,
      pv.size,
      pv.color,
      pv.stock_quantity,
      p.name AS product_name,
      p.slug AS product_slug,
      p.price AS shelf_price,
      p.is_active AS product_active
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = v_variant_id;

    IF NOT FOUND THEN
      v_errors := array_append(v_errors, 'OZ_VARIANT_NOT_FOUND');
      CONTINUE;
    END IF;

    -- The same rule the order uses, so the quote and the charge cannot drift.
    v_unit := public.effective_product_price(v_variant.product_id, v_variant.shelf_price);
    v_line := v_unit * v_qty;
    v_subtotal := v_subtotal + v_line;

    v_lines := v_lines || jsonb_build_object(
      'variant_id', v_variant.variant_id,
      'product_id', v_variant.product_id,
      'name', v_variant.product_name,
      -- The live product's slug and image, so a cart line whose saved copy of
      -- the product is out of date still links and shows the product that will
      -- actually ship.
      'slug', v_variant.product_slug,
      'image_url', (
        SELECT pi.image_url
        FROM public.product_images pi
        WHERE pi.product_id = v_variant.product_id
        ORDER BY pi.is_primary DESC NULLS LAST, pi.sort_order ASC
        LIMIT 1
      ),
      'size', v_variant.size,
      'color', v_variant.color,
      'quantity', v_qty,
      'unit_price', v_unit,
      'shelf_price', v_variant.shelf_price,
      'line_total', v_line,
      'stock', v_variant.stock_quantity,
      'in_stock', v_variant.stock_quantity >= v_qty,
      'available', v_variant.product_active
    );

  END LOOP;

  IF p_governorate IS NOT NULL AND length(trim(p_governorate)) > 0 THEN
    SELECT sr.shipping_fee
    INTO v_shipping
    FROM public.shipping_rates sr
    WHERE sr.governorate = trim(p_governorate)
      AND sr.is_active = TRUE
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'ok', array_length(v_errors, 1) IS NULL,
    'errors', to_jsonb(v_errors),
    'lines', v_lines,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping,
    'total', CASE WHEN v_shipping IS NULL THEN NULL ELSE v_subtotal + v_shipping END
  );

END;
$$;

COMMENT ON FUNCTION public.quote_guest_order(JSONB, TEXT) IS
  'What a cart costs right now, priced by variant through effective_product_price(). Read-only; used by the cart and by the order path to detect a price change between display and submit.';

REVOKE ALL ON FUNCTION public.quote_guest_order(JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quote_guest_order(JSONB, TEXT) TO anon, authenticated, service_role;

COMMIT;
