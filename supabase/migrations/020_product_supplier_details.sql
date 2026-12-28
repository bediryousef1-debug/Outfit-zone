-- Keep supplier pricing and identifiers out of the public products catalogue.
-- Only an authenticated administrator may read or write this metadata.

CREATE TABLE IF NOT EXISTS public.product_supplier_details (
  product_id UUID PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  supplier_price NUMERIC(10, 2) CHECK (supplier_price IS NULL OR supplier_price >= 0),
  supplier_code TEXT,
  supplier_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.product_supplier_details ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.product_supplier_details FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.product_supplier_details TO authenticated, service_role;

DROP POLICY IF EXISTS "Admins can manage product supplier details" ON public.product_supplier_details;
CREATE POLICY "Admins can manage product supplier details"
  ON public.product_supplier_details
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

COMMENT ON TABLE public.product_supplier_details IS
  'Private supplier cost and reference metadata. Never include in public product API responses.';
COMMENT ON COLUMN public.product_supplier_details.supplier_price IS
  'Supplier cost in EGP. Kept outside public.products so customers cannot fetch it.';
COMMENT ON COLUMN public.product_supplier_details.supplier_code IS
  'Internal supplier product code.';
COMMENT ON COLUMN public.product_supplier_details.supplier_reference IS
  'Internal warehouse or source reference supplied by the owner.';
