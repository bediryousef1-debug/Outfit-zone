-- 017: the variant colour column, made explicit in the repo.
--
-- `product_variants.color_hex` exists in the live database but no migration in
-- this repository ever created it, so a fresh environment could not reproduce
-- the schema the app writes to. This file closes that gap and is idempotent: it
-- does nothing on the live database, where the column is already there.
--
-- It changes no data. Correcting the colour values themselves is a separate,
-- deliberate job done row by row from the product photos.
--
-- Not executed as part of this change.

begin;

alter table public.product_variants
  add column if not exists color_hex text not null default '#333333';

comment on column public.product_variants.color_hex is
  'The colour the swatch renders, as a #rrggbb string. The name a customer reads is product_variants.color.';

commit;
