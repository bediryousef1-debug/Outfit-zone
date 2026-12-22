-- ============================================================================
-- Outfit Zone
-- 016_store_sale.sql
--
-- A time-boxed sale that never touches products.price.
--
-- * store_sales        one row per sale: the window it runs in (Cairo time),
--                      plus the Arabic/English label the storefront shows.
-- * product_sale_prices the sale price of each product in that sale.
--
-- The shelf price stays exactly where it is. The sale price only wins while
-- now() is inside the window, so the store returns to its normal prices by
-- itself at ends_at with nothing to undo by hand.
--
-- create_guest_order() reads the same effective price, so the order that is
-- stored charges the sale price and never the shelf price while the sale runs.
-- ============================================================================

BEGIN;

-- 1. The sale window ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.store_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT store_sales_window_valid CHECK (ends_at > starts_at)
);

COMMENT ON TABLE public.store_sales IS
  'Time-boxed store sales. A sale applies only while now() is inside [starts_at, ends_at); products.price is never changed.';

-- 2. Per-product sale prices -------------------------------------------------

CREATE TABLE IF NOT EXISTS public.product_sale_prices (
  sale_id UUID NOT NULL REFERENCES public.store_sales(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sale_price NUMERIC(10, 2) NOT NULL CHECK (sale_price >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (sale_id, product_id)
);

COMMENT ON TABLE public.product_sale_prices IS
  'The price a product sells for inside one sale. The product''s own price column keeps the normal price.';

CREATE INDEX IF NOT EXISTS product_sale_prices_product_id_idx
  ON public.product_sale_prices (product_id);

-- 3. One place that answers "what does this product cost right now?" ---------

CREATE OR REPLACE FUNCTION public.effective_product_price(
  p_product_id UUID,
  p_shelf_price NUMERIC
)
RETURNS NUMERIC
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT sp.sale_price
      FROM public.product_sale_prices sp
      JOIN public.store_sales s ON s.id = sp.sale_id
      WHERE sp.product_id = p_product_id
        AND s.is_active
        AND now() >= s.starts_at
        AND now() < s.ends_at
      ORDER BY s.starts_at DESC
      LIMIT 1
    ),
    p_shelf_price
  );
$$;

COMMENT ON FUNCTION public.effective_product_price(UUID, NUMERIC) IS
  'The price a product is sold for at this moment: the live sale price when a sale is running, otherwise the shelf price passed in.';

-- 4. Public read access (the storefront reads the sale; nobody writes with the anon key)

ALTER TABLE public.store_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_sale_prices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS store_sales_public_read ON public.store_sales;
CREATE POLICY store_sales_public_read ON public.store_sales
  FOR SELECT USING (true);

DROP POLICY IF EXISTS product_sale_prices_public_read ON public.product_sale_prices;
CREATE POLICY product_sale_prices_public_read ON public.product_sale_prices
  FOR SELECT USING (true);

GRANT SELECT ON public.store_sales TO anon, authenticated;
GRANT SELECT ON public.product_sale_prices TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.store_sales FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.product_sale_prices FROM anon, authenticated;

-- 5. Order records remember the shelf price when a sale price was charged -----

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS original_unit_price NUMERIC(10, 2);

COMMENT ON COLUMN public.order_items.original_unit_price IS
  'The product''s shelf price when the line was charged a sale price; NULL when the line was charged the shelf price.';

-- 6. create_guest_order() charges the effective price ------------------------

CREATE OR REPLACE FUNCTION public.create_guest_order(
  p_customer_name TEXT,
  p_phone TEXT,
  p_governorate TEXT,
  p_city TEXT,
  p_address TEXT,
  p_notes TEXT,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order_id UUID;
  v_order_number TEXT;
  v_public_token TEXT;
  v_receipt_token TEXT;
  v_clean_governorate TEXT;
  v_shipping_fee NUMERIC(10, 2);
  v_subtotal NUMERIC(10, 2) := 0;
  v_total NUMERIC(10, 2) := 0;
  v_item JSONB;
  v_variant_id UUID;
  v_qty INT;
  v_line_total NUMERIC(10, 2);
  v_unit_price NUMERIC(10, 2);
  v_variant RECORD;
  v_product RECORD;
  v_rate_exists BOOLEAN;
BEGIN

  -- 1. Validate customer inputs
  IF p_customer_name IS NULL
     OR length(trim(p_customer_name)) < 3 THEN
    RAISE EXCEPTION 'OZ_INVALID_NAME';
  END IF;

  IF p_phone IS NULL
     OR length(trim(p_phone)) < 11 THEN
    RAISE EXCEPTION 'OZ_INVALID_PHONE';
  END IF;

  v_clean_governorate := trim(COALESCE(p_governorate, ''));

  IF length(v_clean_governorate) = 0 THEN
    RAISE EXCEPTION 'OZ_INVALID_GOVERNORATE';
  END IF;

  IF p_city IS NULL
     OR length(trim(p_city)) = 0 THEN
    RAISE EXCEPTION 'OZ_INVALID_CITY';
  END IF;

  IF p_address IS NULL
     OR length(trim(p_address)) < 5 THEN
    RAISE EXCEPTION 'OZ_INVALID_ADDRESS';
  END IF;

  IF p_items IS NULL
     OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'OZ_EMPTY_CART';
  END IF;


  -- 2. Get authoritative shipping fee from DB
  SELECT sr.shipping_fee
  INTO v_shipping_fee
  FROM public.shipping_rates sr
  WHERE sr.governorate = v_clean_governorate
    AND sr.is_active = TRUE
  LIMIT 1;

  IF v_shipping_fee IS NULL THEN

    SELECT EXISTS (
      SELECT 1
      FROM public.shipping_rates sr
      WHERE sr.governorate = v_clean_governorate
    )
    INTO v_rate_exists;

    IF v_rate_exists THEN
      RAISE EXCEPTION 'OZ_SHIPPING_GOVERNORATE_UNAVAILABLE';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.shipping_rates
      LIMIT 1
    ) THEN
      RAISE EXCEPTION 'OZ_SHIPPING_SETTINGS_MISSING';
    END IF;

    RAISE EXCEPTION 'OZ_SHIPPING_GOVERNORATE_UNAVAILABLE';
  END IF;


  -- 3. Validate cart and calculate authoritative subtotal
  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(p_items)
  LOOP

    IF v_item->>'variant_id' IS NULL
       OR NOT (
         v_item->>'variant_id'
         ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       ) THEN
      RAISE EXCEPTION 'OZ_INVALID_VARIANT_ID';
    END IF;

    v_variant_id := (v_item->>'variant_id')::UUID;
    v_qty := COALESCE((v_item->>'quantity')::INT, 0);

    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'OZ_INVALID_QUANTITY';
    END IF;


    -- Lock variant to prevent concurrent stock races
    SELECT pv.*
    INTO v_variant
    FROM public.product_variants pv
    WHERE pv.id = v_variant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'OZ_VARIANT_NOT_FOUND';
    END IF;

    IF v_variant.stock_quantity < v_qty THEN
      RAISE EXCEPTION
        'OZ_INSUFFICIENT_STOCK: requested %, available %',
        v_qty,
        v_variant.stock_quantity;
    END IF;


    -- Product must still be active
    SELECT p.*
    INTO v_product
    FROM public.products p
    WHERE p.id = v_variant.product_id
      AND p.is_active = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'OZ_PRODUCT_NOT_AVAILABLE';
    END IF;


    -- Authoritative server-side price: a running sale price wins over the shelf price
    v_unit_price := public.effective_product_price(v_product.id, v_product.price);

    v_line_total := v_unit_price * v_qty;
    v_subtotal := v_subtotal + v_line_total;

  END LOOP;


  -- 4. Calculate final authoritative total
  v_total := v_subtotal + v_shipping_fee;

  v_order_number := public.generate_order_number();

  v_public_token :=
    encode(extensions.gen_random_bytes(24), 'hex');

  v_receipt_token :=
    encode(extensions.gen_random_bytes(24), 'hex');


  -- 5. Create order
  INSERT INTO public.orders (
    order_number,
    public_token,
    receipt_token,
    customer_name,
    phone,
    governorate,
    city,
    address,
    notes,
    subtotal,
    shipping_fee,
    total,
    status
  )
  VALUES (
    v_order_number,
    v_public_token,
    v_receipt_token,
    trim(p_customer_name),
    trim(p_phone),
    v_clean_governorate,
    trim(p_city),
    trim(p_address),
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    v_subtotal,
    v_shipping_fee,
    v_total,
    'pending'
  )
  RETURNING id INTO v_order_id;


  -- 6. Snapshot order items and decrement stock
  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(p_items)
  LOOP

    v_variant_id := (v_item->>'variant_id')::UUID;
    v_qty := (v_item->>'quantity')::INT;

    SELECT
      pv.*,
      p.name AS product_name,
      p.price AS current_price
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p
      ON p.id = pv.product_id
    WHERE pv.id = v_variant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'OZ_VARIANT_NOT_FOUND';
    END IF;

    v_unit_price := public.effective_product_price(
      v_variant.product_id,
      v_variant.current_price
    );

    v_line_total := v_unit_price * v_qty;


    INSERT INTO public.order_items (
      order_id,
      product_id,
      product_name_snapshot,
      color,
      size,
      quantity,
      unit_price,
      line_total,
      original_unit_price
    )
    VALUES (
      v_order_id,
      v_variant.product_id,
      v_variant.product_name,
      v_variant.color,
      v_variant.size,
      v_qty,
      v_unit_price,
      v_line_total,
      CASE
        WHEN v_unit_price <> v_variant.current_price THEN v_variant.current_price
        ELSE NULL
      END
    );


    UPDATE public.product_variants
    SET
      stock_quantity = stock_quantity - v_qty,
      updated_at = timezone('utc'::text, now())
    WHERE id = v_variant_id;

  END LOOP;


  -- 7. Add initial status history entry
  INSERT INTO public.order_status_history (
    order_id,
    status,
    changed_by
  )
  VALUES (
    v_order_id,
    'pending',
    'customer_checkout'
  );


  -- 8. Return the created order
  RETURN jsonb_build_object(
    'success', TRUE,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'public_token', v_public_token,
    'receipt_token', v_receipt_token,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping_fee,
    'total', v_total
  );

END;
$$;

REVOKE ALL ON FUNCTION public.create_guest_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_guest_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) TO service_role;

COMMIT;
