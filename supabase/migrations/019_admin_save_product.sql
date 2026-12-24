-- 019: the admin product save, in one transaction.
--
-- The admin form used to save a product by issuing a series of separate
-- statements: update the product, delete its images and re-insert them, delete
-- its variants and re-insert them. A failure between those statements left a
-- product with no images or no sizes, and two admins saving at once could
-- interleave. This function does the whole save in one call, so it either
-- commits or rolls back as a unit.
--
-- Variants are matched to the row the same colour and size already occupies,
-- so a save updates stock instead of colliding with the unique key on
-- (product_id, color, size). Images are replaced only when the caller sends an
-- array; the trigger that applies a colour to a new image still runs on insert.
--
-- Client: src/services/api.ts adminUpdateProduct() calls this RPC behind
-- USE_ATOMIC_PRODUCT_SAVE. The old statement-by-statement path is kept as a
-- fallback and is still what the server route uses until it is wired over.

create or replace function public.admin_save_product(
  p_product jsonb,
  p_images jsonb default null,
  p_variants jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
DECLARE
  v_product_id uuid;
  v_var jsonb;
  v_img jsonb;
  v_var_id uuid;
  v_kept_var_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'OZ_UNAUTHORIZED';
  END IF;

  IF p_product->>'id' IS NOT NULL AND p_product->>'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_product_id := (p_product->>'id')::uuid;
    UPDATE public.products SET
      name = trim(p_product->>'name'),
      name_en = NULLIF(p_product->>'name_en', ''),
      slug = trim(p_product->>'slug'),
      description = COALESCE(p_product->>'description', ''),
      description_en = NULLIF(p_product->>'description_en', ''),
      fabric_details = COALESCE(p_product->>'fabric_details', ''),
      fabric_details_en = NULLIF(p_product->>'fabric_details_en', ''),
      sort_order = NULLIF(p_product->>'sort_order', '')::integer,
      category_id = NULLIF(p_product->>'category_id', '')::uuid,
      price = (p_product->>'price')::numeric(10,2),
      compare_at_price = NULLIF(p_product->>'compare_at_price', '')::numeric(10,2),
      is_active = COALESCE((p_product->>'is_active')::boolean, true),
      is_featured = COALESCE((p_product->>'is_featured')::boolean, false),
      is_new = COALESCE((p_product->>'is_new')::boolean, false),
      updated_at = now()
    WHERE id = v_product_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'OZ_PRODUCT_NOT_FOUND'; END IF;
  ELSE
    INSERT INTO public.products (
      name, name_en, slug, description, description_en, fabric_details, fabric_details_en,
      sort_order, category_id, price, compare_at_price, is_active, is_featured, is_new
    ) VALUES (
      trim(p_product->>'name'), NULLIF(p_product->>'name_en', ''), trim(p_product->>'slug'),
      COALESCE(p_product->>'description', ''), NULLIF(p_product->>'description_en', ''),
      COALESCE(p_product->>'fabric_details', ''), NULLIF(p_product->>'fabric_details_en', ''),
      NULLIF(p_product->>'sort_order', '')::integer,
      NULLIF(p_product->>'category_id', '')::uuid,
      (p_product->>'price')::numeric(10,2), NULLIF(p_product->>'compare_at_price', '')::numeric(10,2),
      COALESCE((p_product->>'is_active')::boolean, true),
      COALESCE((p_product->>'is_featured')::boolean, false),
      COALESCE((p_product->>'is_new')::boolean, false)
    ) RETURNING id INTO v_product_id;
  END IF;

  IF p_images IS NOT NULL AND jsonb_typeof(p_images) = 'array' THEN
    DELETE FROM public.product_images WHERE product_id = v_product_id;
    FOR v_img IN SELECT value FROM jsonb_array_elements(p_images) LOOP
      INSERT INTO public.product_images (product_id, image_url, color, sort_order, is_primary)
      VALUES (
        v_product_id,
        v_img->>'image_url',
        NULLIF(v_img->>'color', ''),
        COALESCE((v_img->>'sort_order')::integer, 0),
        COALESCE((v_img->>'is_primary')::boolean, false)
      );
    END LOOP;
  END IF;

  IF p_variants IS NOT NULL AND jsonb_typeof(p_variants) = 'array' THEN
    FOR v_var IN SELECT value FROM jsonb_array_elements(p_variants) LOOP
      v_var_id := NULL;
      IF v_var->>'id' IS NOT NULL AND v_var->>'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        UPDATE public.product_variants SET
          color = trim(v_var->>'color'),
          color_hex = COALESCE(NULLIF(v_var->>'color_hex', ''), '#333333'),
          size = trim(v_var->>'size'),
          stock_quantity = GREATEST(0, COALESCE((v_var->>'stock_quantity')::integer, 0)),
          updated_at = now()
        WHERE id = (v_var->>'id')::uuid AND product_id = v_product_id
        RETURNING id INTO v_var_id;
      END IF;

      -- No id, or an id that belongs elsewhere: match the row this colour and
      -- size already occupies, so the save updates it instead of colliding.
      IF v_var_id IS NULL THEN
        UPDATE public.product_variants SET
          color_hex = COALESCE(NULLIF(v_var->>'color_hex', ''), '#333333'),
          stock_quantity = GREATEST(0, COALESCE((v_var->>'stock_quantity')::integer, 0)),
          updated_at = now()
        WHERE product_id = v_product_id
          AND color = trim(v_var->>'color')
          AND size = trim(v_var->>'size')
        RETURNING id INTO v_var_id;
      END IF;

      IF v_var_id IS NULL THEN
        INSERT INTO public.product_variants (product_id, color, color_hex, size, stock_quantity)
        VALUES (v_product_id, trim(v_var->>'color'), COALESCE(NULLIF(v_var->>'color_hex', ''), '#333333'), trim(v_var->>'size'), GREATEST(0, COALESCE((v_var->>'stock_quantity')::integer, 0)))
        RETURNING id INTO v_var_id;
      END IF;

      v_kept_var_ids := array_append(v_kept_var_ids, v_var_id);
    END LOOP;
  END IF;

  IF cardinality(v_kept_var_ids) > 0 THEN
    DELETE FROM public.product_variants WHERE product_id = v_product_id AND NOT (id = ANY(v_kept_var_ids));
  ELSE
    DELETE FROM public.product_variants WHERE product_id = v_product_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'product_id', v_product_id);
END;
$fn$;
