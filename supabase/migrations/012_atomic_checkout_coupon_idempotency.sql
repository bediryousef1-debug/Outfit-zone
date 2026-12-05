-- 012_atomic_checkout_coupon_idempotency.sql
-- Atomic guest COD checkout. Apply to staging first; do not run against production without approval.
BEGIN;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key UUID,
  ADD COLUMN IF NOT EXISTS idempotency_fingerprint TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key
  ON public.orders(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.coupons
  ADD COLUMN IF NOT EXISTS max_uses_per_customer INTEGER,
  ADD COLUMN IF NOT EXISTS max_discount_amount NUMERIC(10, 2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'coupons_max_uses_per_customer_check'
      AND conrelid = 'public.coupons'::regclass
  ) THEN
    ALTER TABLE public.coupons
      ADD CONSTRAINT coupons_max_uses_per_customer_check
      CHECK (max_uses_per_customer IS NULL OR max_uses_per_customer > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'coupons_max_discount_amount_check'
      AND conrelid = 'public.coupons'::regclass
  ) THEN
    ALTER TABLE public.coupons
      ADD CONSTRAINT coupons_max_discount_amount_check
      CHECK (max_discount_amount IS NULL OR max_discount_amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'coupons_percentage_discount_value_check'
      AND conrelid = 'public.coupons'::regclass
  ) THEN
    ALTER TABLE public.coupons
      ADD CONSTRAINT coupons_percentage_discount_value_check
      CHECK (discount_type <> 'percentage' OR discount_value <= 100);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.create_guest_order_atomic(
  p_customer_name TEXT,
  p_phone TEXT,
  p_governorate TEXT,
  p_city TEXT,
  p_address TEXT,
  p_notes TEXT,
  p_items JSONB,
  p_coupon_code TEXT,
  p_idempotency_key UUID,
  p_order_source TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_order_id UUID;
  v_order_number TEXT;
  v_public_token TEXT;
  v_receipt_token TEXT;
  v_clean_phone TEXT;
  v_shipping_fee NUMERIC(10,2);
  v_subtotal NUMERIC(10,2) := 0;
  v_discount NUMERIC(10,2) := 0;
  v_total NUMERIC(10,2) := 0;
  v_fingerprint TEXT;
  v_item JSONB;
  v_variant RECORD;
  v_product RECORD;
  v_coupon RECORD;
  v_variant_id UUID;
  v_qty INTEGER;
  v_line_total NUMERIC(10,2);
  v_order_items JSONB;
  v_existing RECORD;
  v_coupon_code TEXT;
BEGIN
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'OZ_INVALID_IDEMPOTENCY_KEY';
  END IF;

  -- Serialize requests sharing one idempotency key before checking/inserting the order.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::TEXT, 0));

  IF p_customer_name IS NULL OR length(btrim(p_customer_name)) NOT BETWEEN 3 AND 100
     OR p_phone IS NULL OR p_phone !~ '^01[0125][0-9]{8}$'
     OR p_governorate IS NULL OR length(btrim(p_governorate)) NOT BETWEEN 2 AND 80
     OR p_city IS NULL OR length(btrim(p_city)) NOT BETWEEN 2 AND 100
     OR p_address IS NULL OR length(btrim(p_address)) NOT BETWEEN 5 AND 500
     OR (p_notes IS NOT NULL AND length(p_notes) > 500) THEN
    RAISE EXCEPTION 'OZ_INVALID_CUSTOMER_DATA';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) < 1
     OR jsonb_array_length(p_items) > 30 THEN
    RAISE EXCEPTION 'OZ_INVALID_CART';
  END IF;

  v_clean_phone := regexp_replace(p_phone, '\D', '', 'g');
  v_fingerprint := encode(digest(
    concat_ws('|',
      btrim(p_customer_name),
      v_clean_phone,
      btrim(p_governorate),
      btrim(p_city),
      btrim(p_address),
      coalesce(p_notes, ''),
      coalesce(upper(btrim(p_coupon_code)), ''),
      p_items::text
    ), 'sha256'), 'hex');

  -- A retry with the same key returns the original order and never consumes stock twice.
  SELECT o.* INTO v_existing
  FROM public.orders o
  WHERE o.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.idempotency_fingerprint IS DISTINCT FROM v_fingerprint THEN
      RAISE EXCEPTION 'OZ_IDEMPOTENCY_CONFLICT';
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'product_name', oi.product_name_snapshot,
      'color', oi.color,
      'size', oi.size,
      'quantity', oi.quantity,
      'unit_price', oi.unit_price,
      'line_total', oi.line_total
    ) ORDER BY oi.id), '[]'::jsonb)
    INTO v_order_items
    FROM public.order_items oi
    WHERE oi.order_id = v_existing.id;

    RETURN jsonb_build_object(
      'success', true,
      'idempotent_replay', true,
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'public_token', v_existing.public_token,
      'receipt_token', v_existing.receipt_token,
      'subtotal', v_existing.subtotal,
      'discount_amount', coalesce(v_existing.discount_amount, 0),
      'coupon_code', v_existing.coupon_code,
      'shipping_fee', v_existing.shipping_fee,
      'total', v_existing.total,
      'created_at', v_existing.created_at,
      'items', v_order_items
    );
  END IF;

  -- Validate all variant IDs and quantities before acquiring locks.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_items) AS e(value)
    WHERE jsonb_typeof(e.value) <> 'object'
       OR coalesce(e.value->>'variant_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR CASE
            WHEN coalesce(e.value->>'quantity', '') ~ '^[0-9]{1,2}
  ) THEN
    RAISE EXCEPTION 'OZ_INVALID_CART_ITEM';
  END IF;

  IF EXISTS (
    SELECT e.value->>'variant_id'
    FROM jsonb_array_elements(p_items) AS e(value)
    GROUP BY e.value->>'variant_id'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'OZ_DUPLICATE_VARIANT';
  END IF;

  -- Lock inventory rows in deterministic order to avoid cross-cart deadlocks.
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(p_items)
    ORDER BY value->>'variant_id'
  LOOP
    v_variant_id := (v_item->>'variant_id')::UUID;
    v_qty := (v_item->>'quantity')::INTEGER;

    SELECT pv.*, p.price AS current_price, p.name AS current_name, p.is_active AS product_active
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = v_variant_id
    FOR UPDATE OF pv;

    IF NOT FOUND OR v_variant.product_active IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'OZ_PRODUCT_NOT_AVAILABLE';
    END IF;

    IF v_variant.stock_quantity < v_qty THEN
      RAISE EXCEPTION 'OZ_INSUFFICIENT_STOCK';
    END IF;

    IF v_variant.current_price IS NULL OR v_variant.current_price < 0 THEN
      RAISE EXCEPTION 'OZ_INVALID_PRODUCT_PRICE';
    END IF;

    v_subtotal := v_subtotal + (v_variant.current_price * v_qty);
  END LOOP;

  SELECT sr.shipping_fee INTO v_shipping_fee
  FROM public.shipping_rates sr
  WHERE sr.governorate = btrim(p_governorate)
    AND sr.is_active = TRUE
  LIMIT 1;

  IF v_shipping_fee IS NULL OR v_shipping_fee < 0 THEN
    RAISE EXCEPTION 'OZ_SHIPPING_GOVERNORATE_UNAVAILABLE';
  END IF;

  v_coupon_code := nullif(upper(btrim(coalesce(p_coupon_code, ''))), '');

  IF v_coupon_code IS NOT NULL THEN
    -- Serializes all redemptions of this coupon, preventing concurrent overuse.
    SELECT c.* INTO v_coupon
    FROM public.coupons c
    WHERE upper(c.code) = v_coupon_code
    FOR UPDATE;

    IF NOT FOUND OR v_coupon.is_active IS DISTINCT FROM TRUE
       OR (v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at <= now())
       OR (v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses)
       OR v_subtotal < coalesce(v_coupon.min_order_amount, 0)
       OR v_coupon.discount_value <= 0
       OR (v_coupon.discount_type = 'percentage' AND v_coupon.discount_value > 100)
       OR v_coupon.discount_type NOT IN ('percentage', 'fixed') THEN
      RAISE EXCEPTION 'OZ_COUPON_INVALID';
    END IF;

    IF v_coupon.max_uses_per_customer IS NOT NULL THEN
      IF (
        SELECT count(*)
        FROM public.orders o
        WHERE
          CASE
            WHEN regexp_replace(o.phone, '\D', '', 'g') LIKE '0020%' THEN substring(regexp_replace(o.phone, '\D', '', 'g') FROM 5)
            WHEN regexp_replace(o.phone, '\D', '', 'g') LIKE '20%' THEN substring(regexp_replace(o.phone, '\D', '', 'g') FROM 3)
            ELSE regexp_replace(o.phone, '\D', '', 'g')
          END = v_clean_phone
          AND upper(coalesce(o.coupon_code, '')) = v_coupon_code
          AND coalesce(o.discount_amount, 0) > 0
          AND o.status <> 'cancelled'
      ) >= v_coupon.max_uses_per_customer THEN
        RAISE EXCEPTION 'OZ_COUPON_CUSTOMER_LIMIT';
      END IF;
    END IF;

    IF v_coupon.discount_type = 'percentage' THEN
      v_discount := round(v_subtotal * v_coupon.discount_value / 100, 2);
    ELSE
      v_discount := least(v_coupon.discount_value, v_subtotal);
    END IF;

    IF v_coupon.max_discount_amount IS NOT NULL THEN
      v_discount := least(v_discount, v_coupon.max_discount_amount);
    END IF;

    v_discount := least(greatest(v_discount, 0), v_subtotal);
  END IF;

  v_total := (v_subtotal - v_discount) + v_shipping_fee;
  v_order_number := public.generate_order_number();
  v_public_token := encode(public.gen_random_bytes(24), 'hex');
  v_receipt_token := encode(public.gen_random_bytes(24), 'hex');

  INSERT INTO public.orders (
    order_number, public_token, receipt_token, customer_name, phone,
    governorate, city, address, notes, subtotal, shipping_fee, total,
    status, order_source, coupon_code, discount_amount,
    idempotency_key, idempotency_fingerprint
  ) VALUES (
    v_order_number, v_public_token, v_receipt_token, btrim(p_customer_name), v_clean_phone,
    btrim(p_governorate), btrim(p_city), btrim(p_address), nullif(btrim(coalesce(p_notes, '')), ''),
    v_subtotal, v_shipping_fee, v_total, 'pending',
    coalesce(nullif(btrim(p_order_source), ''), 'Direct'),
    CASE WHEN v_discount > 0 THEN v_coupon_code ELSE NULL END,
    v_discount, p_idempotency_key, v_fingerprint
  )
  RETURNING id INTO v_order_id;

  -- Inventory remains locked from the validation loop until the transaction commits.
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->>'variant_id'
  LOOP
    v_variant_id := (v_item->>'variant_id')::UUID;
    v_qty := (v_item->>'quantity')::INTEGER;

    SELECT pv.*, p.name AS current_name, p.price AS current_price
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = v_variant_id AND p.is_active = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'OZ_PRODUCT_NOT_AVAILABLE';
    END IF;

    v_line_total := v_variant.current_price * v_qty;

    INSERT INTO public.order_items (
      order_id, product_id, product_name_snapshot, color, size,
      quantity, unit_price, line_total
    ) VALUES (
      v_order_id, v_variant.product_id, v_variant.current_name,
      v_variant.color, v_variant.size, v_qty, v_variant.current_price, v_line_total
    );

    UPDATE public.product_variants
    SET stock_quantity = stock_quantity - v_qty,
        updated_at = timezone('utc'::text, now())
    WHERE id = v_variant_id AND stock_quantity >= v_qty;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'OZ_INSUFFICIENT_STOCK';
    END IF;
  END LOOP;

  INSERT INTO public.order_status_history(order_id, status, changed_by)
  VALUES (v_order_id, 'pending', 'customer_checkout');

  IF v_discount > 0 THEN
    UPDATE public.coupons
    SET used_count = used_count + 1,
        updated_at = timezone('utc'::text, now())
    WHERE id = v_coupon.id;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_name', oi.product_name_snapshot,
    'color', oi.color,
    'size', oi.size,
    'quantity', oi.quantity,
    'unit_price', oi.unit_price,
    'line_total', oi.line_total
  ) ORDER BY oi.id), '[]'::jsonb)
  INTO v_order_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'idempotent_replay', false,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'public_token', v_public_token,
    'receipt_token', v_receipt_token,
    'subtotal', v_subtotal,
    'discount_amount', v_discount,
    'coupon_code', CASE WHEN v_discount > 0 THEN v_coupon_code ELSE NULL END,
    'shipping_fee', v_shipping_fee,
    'total', v_total,
    'created_at', timezone('utc'::text, now()),
    'items', v_order_items
  );
END;
$function$;

-- Disable the legacy public RPC; the server now calls the atomic, service-role-only RPC.
REVOKE ALL ON FUNCTION public.create_guest_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB)
  TO service_role;

REVOKE ALL ON FUNCTION public.create_guest_order_atomic(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, UUID, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_order_atomic(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, UUID, TEXT
) TO service_role;

COMMIT;

            THEN (e.value->>'quantity')::INTEGER NOT BETWEEN 1 AND 99
            ELSE TRUE
          END
  ) THEN
    RAISE EXCEPTION 'OZ_INVALID_CART_ITEM';
  END IF;

  IF EXISTS (
    SELECT e.value->>'variant_id'
    FROM jsonb_array_elements(p_items) AS e(value)
    GROUP BY e.value->>'variant_id'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'OZ_DUPLICATE_VARIANT';
  END IF;

  -- Lock inventory rows in deterministic order to avoid cross-cart deadlocks.
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(p_items)
    ORDER BY value->>'variant_id'
  LOOP
    v_variant_id := (v_item->>'variant_id')::UUID;
    v_qty := (v_item->>'quantity')::INTEGER;

    SELECT pv.*, p.price AS current_price, p.name AS current_name, p.is_active AS product_active
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = v_variant_id
    FOR UPDATE OF pv;

    IF NOT FOUND OR v_variant.product_active IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'OZ_PRODUCT_NOT_AVAILABLE';
    END IF;

    IF v_variant.stock_quantity < v_qty THEN
      RAISE EXCEPTION 'OZ_INSUFFICIENT_STOCK';
    END IF;

    IF v_variant.current_price IS NULL OR v_variant.current_price < 0 THEN
      RAISE EXCEPTION 'OZ_INVALID_PRODUCT_PRICE';
    END IF;

    v_subtotal := v_subtotal + (v_variant.current_price * v_qty);
  END LOOP;

  SELECT sr.shipping_fee INTO v_shipping_fee
  FROM public.shipping_rates sr
  WHERE sr.governorate = btrim(p_governorate)
    AND sr.is_active = TRUE
  LIMIT 1;

  IF v_shipping_fee IS NULL OR v_shipping_fee < 0 THEN
    RAISE EXCEPTION 'OZ_SHIPPING_GOVERNORATE_UNAVAILABLE';
  END IF;

  v_coupon_code := nullif(upper(btrim(coalesce(p_coupon_code, ''))), '');

  IF v_coupon_code IS NOT NULL THEN
    -- Serializes all redemptions of this coupon, preventing concurrent overuse.
    SELECT c.* INTO v_coupon
    FROM public.coupons c
    WHERE upper(c.code) = v_coupon_code
    FOR UPDATE;

    IF NOT FOUND OR v_coupon.is_active IS DISTINCT FROM TRUE
       OR (v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at <= now())
       OR (v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses)
       OR v_subtotal < coalesce(v_coupon.min_order_amount, 0)
       OR v_coupon.discount_value <= 0
       OR (v_coupon.discount_type = 'percentage' AND v_coupon.discount_value > 100)
       OR v_coupon.discount_type NOT IN ('percentage', 'fixed') THEN
      RAISE EXCEPTION 'OZ_COUPON_INVALID';
    END IF;

    IF v_coupon.max_uses_per_customer IS NOT NULL THEN
      IF (
        SELECT count(*)
        FROM public.orders o
        WHERE
          CASE
            WHEN regexp_replace(o.phone, '\D', '', 'g') LIKE '0020%' THEN substring(regexp_replace(o.phone, '\D', '', 'g') FROM 5)
            WHEN regexp_replace(o.phone, '\D', '', 'g') LIKE '20%' THEN substring(regexp_replace(o.phone, '\D', '', 'g') FROM 3)
            ELSE regexp_replace(o.phone, '\D', '', 'g')
          END = v_clean_phone
          AND upper(coalesce(o.coupon_code, '')) = v_coupon_code
          AND coalesce(o.discount_amount, 0) > 0
          AND o.status <> 'cancelled'
      ) >= v_coupon.max_uses_per_customer THEN
        RAISE EXCEPTION 'OZ_COUPON_CUSTOMER_LIMIT';
      END IF;
    END IF;

    IF v_coupon.discount_type = 'percentage' THEN
      v_discount := round(v_subtotal * v_coupon.discount_value / 100, 2);
    ELSE
      v_discount := least(v_coupon.discount_value, v_subtotal);
    END IF;

    IF v_coupon.max_discount_amount IS NOT NULL THEN
      v_discount := least(v_discount, v_coupon.max_discount_amount);
    END IF;

    v_discount := least(greatest(v_discount, 0), v_subtotal);
  END IF;

  v_total := (v_subtotal - v_discount) + v_shipping_fee;
  v_order_number := public.generate_order_number();
  v_public_token := encode(public.gen_random_bytes(24), 'hex');
  v_receipt_token := encode(public.gen_random_bytes(24), 'hex');

  INSERT INTO public.orders (
    order_number, public_token, receipt_token, customer_name, phone,
    governorate, city, address, notes, subtotal, shipping_fee, total,
    status, order_source, coupon_code, discount_amount,
    idempotency_key, idempotency_fingerprint
  ) VALUES (
    v_order_number, v_public_token, v_receipt_token, btrim(p_customer_name), v_clean_phone,
    btrim(p_governorate), btrim(p_city), btrim(p_address), nullif(btrim(coalesce(p_notes, '')), ''),
    v_subtotal, v_shipping_fee, v_total, 'pending',
    coalesce(nullif(btrim(p_order_source), ''), 'Direct'),
    CASE WHEN v_discount > 0 THEN v_coupon_code ELSE NULL END,
    v_discount, p_idempotency_key, v_fingerprint
  )
  RETURNING id INTO v_order_id;

  -- Inventory remains locked from the validation loop until the transaction commits.
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->>'variant_id'
  LOOP
    v_variant_id := (v_item->>'variant_id')::UUID;
    v_qty := (v_item->>'quantity')::INTEGER;

    SELECT pv.*, p.name AS current_name, p.price AS current_price
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = v_variant_id AND p.is_active = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'OZ_PRODUCT_NOT_AVAILABLE';
    END IF;

    v_line_total := v_variant.current_price * v_qty;

    INSERT INTO public.order_items (
      order_id, product_id, product_name_snapshot, color, size,
      quantity, unit_price, line_total
    ) VALUES (
      v_order_id, v_variant.product_id, v_variant.current_name,
      v_variant.color, v_variant.size, v_qty, v_variant.current_price, v_line_total
    );

    UPDATE public.product_variants
    SET stock_quantity = stock_quantity - v_qty,
        updated_at = timezone('utc'::text, now())
    WHERE id = v_variant_id AND stock_quantity >= v_qty;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'OZ_INSUFFICIENT_STOCK';
    END IF;
  END LOOP;

  INSERT INTO public.order_status_history(order_id, status, changed_by)
  VALUES (v_order_id, 'pending', 'customer_checkout');

  IF v_discount > 0 THEN
    UPDATE public.coupons
    SET used_count = used_count + 1,
        updated_at = timezone('utc'::text, now())
    WHERE id = v_coupon.id;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_name', oi.product_name_snapshot,
    'color', oi.color,
    'size', oi.size,
    'quantity', oi.quantity,
    'unit_price', oi.unit_price,
    'line_total', oi.line_total
  ) ORDER BY oi.id), '[]'::jsonb)
  INTO v_order_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'idempotent_replay', false,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'public_token', v_public_token,
    'receipt_token', v_receipt_token,
    'subtotal', v_subtotal,
    'discount_amount', v_discount,
    'coupon_code', CASE WHEN v_discount > 0 THEN v_coupon_code ELSE NULL END,
    'shipping_fee', v_shipping_fee,
    'total', v_total,
    'created_at', timezone('utc'::text, now()),
    'items', v_order_items
  );
END;
$function$;

-- Disable the legacy public RPC; the server now calls the atomic, service-role-only RPC.
REVOKE ALL ON FUNCTION public.create_guest_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB)
  TO service_role;

REVOKE ALL ON FUNCTION public.create_guest_order_atomic(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, UUID, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_order_atomic(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, UUID, TEXT
) TO service_role;

COMMIT;
