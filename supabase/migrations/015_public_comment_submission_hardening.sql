-- 015_public_comment_submission_hardening.sql
-- Public comment writes now pass through the rate-limited server API.
BEGIN;

REVOKE INSERT ON TABLE public.product_comments FROM anon;
REVOKE INSERT ON TABLE public.product_reviews FROM anon;

-- Authenticated non-admin accounts must not bypass the public server-side rate limiter.
-- Admin insert policies remain in place and continue to authorize verified administrators.
DROP POLICY IF EXISTS "Customers can submit product_comments" ON public.product_comments;
DROP POLICY IF EXISTS "Customers can submit product reviews" ON public.product_reviews;
DROP POLICY IF EXISTS "Customers can submit product comments" ON public.product_comments;

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'product_comments_public_length_bounds'
      AND conrelid = 'public.product_comments'::regclass
  ) THEN
    ALTER TABLE public.product_comments
      ADD CONSTRAINT product_comments_public_length_bounds
      CHECK (
        char_length(trim(customer_name)) BETWEEN 2 AND 80
        AND char_length(trim(comment)) BETWEEN 2 AND 1000
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'product_reviews_public_length_bounds'
      AND conrelid = 'public.product_reviews'::regclass
  ) THEN
    ALTER TABLE public.product_reviews
      ADD CONSTRAINT product_reviews_public_length_bounds
      CHECK (
        char_length(trim(customer_name)) BETWEEN 2 AND 80
        AND char_length(trim(review_text)) BETWEEN 2 AND 2000
      ) NOT VALID;
  END IF;
END;
$constraints$;

COMMIT;
