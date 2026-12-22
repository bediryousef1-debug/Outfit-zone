-- 015: remember the colour each product photo shows, so an admin save
-- (which deletes and re-inserts product_images without a colour) keeps it.
create table if not exists public.product_image_colours (
  product_id uuid not null,
  image_url text not null,
  color text not null,
  updated_at timestamptz not null default now(),
  primary key (product_id, image_url)
);

alter table public.product_image_colours enable row level security;

create or replace function public.apply_image_colour()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.color is null or btrim(new.color) = '' then
    select c.color into new.color
      from public.product_image_colours c
     where c.product_id = new.product_id
       and c.image_url = new.image_url;
  elsif new.color is not null then
    insert into public.product_image_colours (product_id, image_url, color)
    values (new.product_id, new.image_url, new.color)
    on conflict (product_id, image_url)
      do update set color = excluded.color, updated_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_apply_image_colour on public.product_images;
create trigger trg_apply_image_colour
before insert or update on public.product_images
for each row execute function public.apply_image_colour();

insert into public.product_image_colours (product_id, image_url, color)
select product_id, image_url, color from public.product_images where color is not null
on conflict (product_id, image_url) do update set color = excluded.color;
