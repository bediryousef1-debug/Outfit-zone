-- Temporary: coupons read from the database instead of the server's JSON, and
-- switched off for the whole of the year-end sale window.
-- The server reads this view exactly as it would read a coupons table.
create or replace view public.coupons as
select
  c.id,
  c.code,
  c.discount_type,
  c.discount_value,
  c.min_order_amount,
  c.used_count,
  c.max_uses_per_customer,
  case
    when exists (
      select 1 from public.store_sales s
      where s.is_active
        and now() >= s.starts_at
        and now() < s.ends_at
    ) then false
    else true
  end as is_active,
  c.created_at,
  c.updated_at
from (values
  ('cpn_oz10', 'OZ10', 'percentage', 10::numeric, 0::numeric, 0, 1, now(), now()),
  ('cpn_welcome50', 'WELCOME50', 'fixed', 50::numeric, 300::numeric, 0, null::int, now(), now())
) as c(id, code, discount_type, discount_value, min_order_amount, used_count, max_uses_per_customer, created_at, updated_at);

comment on view public.coupons is
  'Temporary bridge while the coupon block cannot be deployed: the two live coupons, with is_active forced false during any live store_sales window. Drop it once the coupon block is on production.';

grant select on public.coupons to anon, authenticated;
