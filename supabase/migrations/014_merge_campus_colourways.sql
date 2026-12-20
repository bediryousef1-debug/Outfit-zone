-- One product per model: the four Adidas Campus colourways were imported as four
-- products. They are the same shoe (same supplier price 450, same sizes 41-45,
-- ten of each) in four colourways, so they become one product with four colours.
--
-- Nothing is deleted: the three products that fold in are deactivated, their
-- variants and photos move to the surviving product, and every old slug answers
-- through product_redirects so an existing link still lands on the right shoe.

BEGIN;

-- A photo can belong to a colour, so picking a colour can show that colour's
-- photo instead of guessing from the position in the gallery.
ALTER TABLE public.product_images ADD COLUMN IF NOT EXISTS color text;

-- Old product slugs, kept alive as redirects after a merge.
CREATE TABLE IF NOT EXISTS public.product_redirects (
  old_slug text PRIMARY KEY,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.product_redirects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read product redirects" ON public.product_redirects;
CREATE POLICY "Public can read product redirects"
  ON public.product_redirects FOR SELECT USING (true);

-- 1. Distinct colour names, read off the photos:
--    CAMPUS01 dark grey with white stripes, CAMPUS02 white with black stripes,
--    CAMPUS04 all black, and the fourth listing is beige with olive stripes.
UPDATE public.product_variants SET color = 'رمادي غامق'
  WHERE product_id = 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b' AND color = 'أسود';
UPDATE public.product_images SET color = 'رمادي غامق'
  WHERE product_id = 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b';

UPDATE public.product_variants SET color = 'أبيض'
  WHERE product_id = '2dcfda30-340a-4ebb-8e18-4b9a1b99c8dc' AND color = 'أسود';
UPDATE public.product_images SET color = 'أبيض'
  WHERE product_id = '2dcfda30-340a-4ebb-8e18-4b9a1b99c8dc';

UPDATE public.product_variants SET color = 'أسود'
  WHERE product_id = '152b7539-87d6-476d-8ec7-cd3331cccbf2';
UPDATE public.product_images SET color = 'أسود'
  WHERE product_id = '152b7539-87d6-476d-8ec7-cd3331cccbf2';

UPDATE public.product_variants SET color = 'بيج'
  WHERE product_id = 'bb6bbed6-c964-4229-a51b-7db946ca6027';
UPDATE public.product_images SET color = 'بيج'
  WHERE product_id = 'bb6bbed6-c964-4229-a51b-7db946ca6027';

-- 2. Move the variants and photos onto the surviving product.
UPDATE public.product_variants
  SET product_id = 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b'
  WHERE product_id IN (
    '2dcfda30-340a-4ebb-8e18-4b9a1b99c8dc',
    '152b7539-87d6-476d-8ec7-cd3331cccbf2',
    'bb6bbed6-c964-4229-a51b-7db946ca6027'
  );

UPDATE public.product_images
  SET product_id = 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b',
      is_primary = false
  WHERE product_id IN (
    '2dcfda30-340a-4ebb-8e18-4b9a1b99c8dc',
    '152b7539-87d6-476d-8ec7-cd3331cccbf2',
    'bb6bbed6-c964-4229-a51b-7db946ca6027'
  );

-- 3. Gallery order follows the colour order the page shows: black, white, grey, beige.
UPDATE public.product_images SET sort_order = 0 WHERE product_id = 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b' AND color = 'أسود';
UPDATE public.product_images SET sort_order = 1 WHERE product_id = 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b' AND color = 'أبيض';
UPDATE public.product_images SET sort_order = 2 WHERE product_id = 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b' AND color = 'رمادي غامق';
UPDATE public.product_images SET sort_order = 3 WHERE product_id = 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b' AND color = 'بيج';

-- 4. The surviving product carries the model name.
UPDATE public.products
  SET name = 'سنيكرز كامبوس',
      description = 'سنيكرز كامبوس بتصميم رياضي كلاسيك، متوفر بأربعة ألوان: أسود، أبيض، رمادي غامق، وبيج. اختر اللون والمقاس.'
  WHERE id = 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b';

-- 5. The three that fold in are hidden, never deleted.
UPDATE public.products
  SET is_active = false
  WHERE id IN (
    '2dcfda30-340a-4ebb-8e18-4b9a1b99c8dc',
    '152b7539-87d6-476d-8ec7-cd3331cccbf2',
    'bb6bbed6-c964-4229-a51b-7db946ca6027'
  );

-- 6. Every old link answers with the merged product.
INSERT INTO public.product_redirects (old_slug, product_id) VALUES
  ('shoe-990364', 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b'),
  ('shoe-990367', 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b'),
  ('shoe-990366', 'b955406a-ad21-45bd-b3cb-d1b1c8439e3b')
ON CONFLICT (old_slug) DO UPDATE SET product_id = EXCLUDED.product_id;

COMMIT;
