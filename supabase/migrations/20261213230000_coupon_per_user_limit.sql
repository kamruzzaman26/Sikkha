-- Coupon per-customer limits, fixed discounts, and safe public coupon metadata.
-- Forward-only migration: existing percentage coupons are backfilled without
-- changing any historical order or redemption snapshot.

alter table public.coupons
  add column per_user_limit integer,
  add column discount_type text not null default 'percent',
  add column discount_value numeric(12, 2),
  add column max_discount numeric(12, 2);

update public.coupons
set discount_value = discount_percent
where discount_value is null;

alter table public.coupons
  alter column discount_value set not null,
  drop constraint if exists coupons_percent_range,
  add constraint coupons_percent_range
    check (discount_percent > 0 and discount_percent <= 100),
  add constraint coupons_per_user_limit_check
    check (per_user_limit is null or per_user_limit > 0),
  add constraint coupons_discount_type_check
    check (discount_type in ('percent', 'fixed')),
  add constraint coupons_discount_value_check
    check (
      discount_value > 0
      and (discount_type <> 'percent' or discount_value <= 100)
    ),
  add constraint coupons_max_discount_check
    check (max_discount is null or max_discount > 0);

-- Preserve the legacy RPC result shape for preview; fixed discounts return
-- discount_percent = 0 and the exact discount amount in the discount column.
create or replace function private.preview_coupon(p_code text, p_subtotal numeric)
returns table (status text, discount_percent numeric, discount numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c record;
  requesting_user uuid := auth.uid();
  normalized text := upper(btrim(coalesce(p_code, '')));
  prior_uses bigint := 0;
  calculated_discount numeric(20, 2);
begin
  if requesting_user is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if normalized !~ '^[A-Z0-9]{3,20}$' then
    return query select 'not_found'::text, 0::numeric, 0::numeric; return;
  end if;

  select * into c from public.coupons where code = normalized;
  if not found then
    return query select 'not_found'::text, 0::numeric, 0::numeric; return;
  end if;
  if not c.is_active then return query select 'inactive'::text, 0::numeric, 0::numeric; return; end if;
  if c.starts_at is not null and c.starts_at > now() then
    return query select 'not_started'::text, 0::numeric, 0::numeric; return;
  end if;
  if c.expires_at is not null and c.expires_at <= now() then
    return query select 'expired'::text, 0::numeric, 0::numeric; return;
  end if;
  if c.usage_limit is not null and c.used_count >= c.usage_limit then
    return query select 'used_up'::text, 0::numeric, 0::numeric; return;
  end if;

  if c.per_user_limit is not null then
    select count(*) into prior_uses
    from public.coupon_redemptions r
    where r.coupon_id = c.id and r.user_id = requesting_user;
    if prior_uses >= c.per_user_limit then
      return query select 'per_user_limit'::text, 0::numeric, 0::numeric; return;
    end if;
  end if;

  if coalesce(p_subtotal, 0) < c.min_order_amount then
    return query select 'min_order'::text, 0::numeric, 0::numeric; return;
  end if;

  if c.discount_type = 'fixed' then
    calculated_discount := least(greatest(coalesce(p_subtotal, 0), 0), c.discount_value);
  else
    calculated_discount := round(greatest(coalesce(p_subtotal, 0), 0) * c.discount_value / 100, 2);
  end if;
  if c.max_discount is not null then
    calculated_discount := least(calculated_discount, c.max_discount);
  end if;

  return query
    select 'ok'::text,
      case when c.discount_type = 'percent' then c.discount_value else 0::numeric end,
      least(greatest(coalesce(p_subtotal, 0), 0), calculated_discount);
end;
$$;

revoke all on function private.preview_coupon(text, numeric) from public, anon;
grant execute on function private.preview_coupon(text, numeric) to authenticated;

-- Keep the coupon row lock as the serialization point. The per-user redemption
-- count is checked only after acquiring it, so concurrent requests for the
-- same coupon observe the previous committed redemption before proceeding.
create or replace function private.place_order_with_coupon(
  p_idempotency_key uuid,
  p_customer_name text,
  p_customer_phone text,
  p_delivery_address text,
  p_payment_method_id uuid,
  p_items jsonb,
  p_referral_code text default null,
  p_coupon_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  requesting_user uuid := auth.uid();
  new_order_id uuid;
  order_row record;
  coupon_row record;
  normalized_code text := upper(btrim(coalesce(p_coupon_code, '')));
  discount numeric(20, 2);
  prior_uses bigint := 0;
begin
  if requesting_user is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  new_order_id := public.place_order_with_referral(
    p_idempotency_key, p_customer_name, p_customer_phone, p_delivery_address,
    p_payment_method_id, p_items, p_referral_code
  );

  if normalized_code = '' then
    return new_order_id;
  end if;

  select id, total_amount, created_at into order_row
  from public.orders where id = new_order_id and user_id = requesting_user;
  -- A replayed idempotent request returns its existing order without reapplying.
  if order_row.created_at <> now() then
    return new_order_id;
  end if;

  if normalized_code !~ '^[A-Z0-9]{3,20}$' then
    raise exception 'coupon_not_found' using errcode = '22023';
  end if;

  select * into coupon_row
  from public.coupons
  where code = normalized_code
  for update;

  if not found then raise exception 'coupon_not_found' using errcode = '22023'; end if;
  if not coupon_row.is_active then raise exception 'coupon_inactive' using errcode = '22023'; end if;
  if coupon_row.starts_at is not null and coupon_row.starts_at > now() then
    raise exception 'coupon_not_started' using errcode = '22023';
  end if;
  if coupon_row.expires_at is not null and coupon_row.expires_at <= now() then
    raise exception 'coupon_expired' using errcode = '22023';
  end if;
  if coupon_row.usage_limit is not null and coupon_row.used_count >= coupon_row.usage_limit then
    raise exception 'coupon_used_up' using errcode = '22023';
  end if;

  if coupon_row.per_user_limit is not null then
    if requesting_user is null then
      raise exception 'coupon_login_required' using errcode = '42501';
    end if;
    select count(*) into prior_uses
    from public.coupon_redemptions r
    where r.coupon_id = coupon_row.id and r.user_id = requesting_user;
    if prior_uses >= coupon_row.per_user_limit then
      raise exception 'coupon_per_user_limit' using errcode = '22023';
    end if;
  end if;

  if order_row.total_amount < coupon_row.min_order_amount then
    raise exception 'coupon_min_order' using errcode = '22023';
  end if;

  if coupon_row.discount_type = 'fixed' then
    discount := least(order_row.total_amount, coupon_row.discount_value);
  else
    discount := round(order_row.total_amount * coupon_row.discount_value / 100, 2);
  end if;
  if coupon_row.max_discount is not null then
    discount := least(discount, coupon_row.max_discount);
  end if;
  discount := least(order_row.total_amount, greatest(discount, 0));

  update public.orders
  set total_amount = total_amount - discount,
      discount_amount = discount,
      coupon_code = normalized_code,
      updated_at = now()
  where id = new_order_id;

  update public.affiliate_order_referrals
  set order_total = order_row.total_amount - discount
  where order_id = new_order_id;

  update public.coupons
  set used_count = used_count + 1, updated_at = now()
  where id = coupon_row.id;

  insert into public.coupon_redemptions (coupon_id, order_id, user_id, discount_amount)
  values (coupon_row.id, new_order_id, requesting_user, discount);

  return new_order_id;
end;
$$;

revoke all on function private.place_order_with_coupon(uuid, text, text, text, uuid, jsonb, text, text) from public, anon;
grant execute on function private.place_order_with_coupon(uuid, text, text, text, uuid, jsonb, text, text) to authenticated;

-- Rebuild the public-coupon projection with only customer-safe fields.
-- Drop/recreate is required because PostgreSQL cannot change a RETURNS TABLE
-- row shape with CREATE OR REPLACE.
drop function if exists public.get_public_coupons();
drop function if exists private.get_public_coupons();

create function private.get_public_coupons()
returns table (
  code text,
  description text,
  discount_percent numeric,
  discount_type text,
  discount_value numeric,
  max_discount numeric,
  expires_at timestamptz,
  min_order_amount numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.code,
    c.description,
    case when c.discount_type = 'percent' then c.discount_value else 0::numeric end,
    c.discount_type,
    c.discount_value,
    c.max_discount,
    c.expires_at,
    c.min_order_amount
  from public.coupons c
  where c.is_active
    and c.show_publicly
    and (c.starts_at is null or c.starts_at <= now())
    and (c.expires_at is null or c.expires_at > now())
    and (c.usage_limit is null or c.used_count < c.usage_limit)
  order by c.code;
$$;

revoke all on function private.get_public_coupons() from public;
grant execute on function private.get_public_coupons() to anon, authenticated;

create function public.get_public_coupons()
returns table (
  code text,
  description text,
  discount_percent numeric,
  discount_type text,
  discount_value numeric,
  max_discount numeric,
  expires_at timestamptz,
  min_order_amount numeric
)
language sql
stable
set search_path = ''
as $$ select * from private.get_public_coupons() $$;

revoke all on function public.get_public_coupons() from public;
grant execute on function public.get_public_coupons() to anon, authenticated;

-- Keep public RPC wrappers and the 10-argument shipping overload intact.
