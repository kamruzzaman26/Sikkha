-- P0 hardening: serialize Super Admin transitions, synchronize legacy admin role,
-- and replace overlapping products policies with permission-based access.
-- Forward-only migration; intentionally does not alter live data outside role sync.

create or replace function private.admin_set_staff_role(p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  caller uuid := (select auth.uid());
  v_old_role text;
  v_super_admin_count bigint;
begin
  if caller is null or p_user is null then
    raise exception 'authenticated caller and target user are required'
      using errcode = '42501';
  end if;

  if p_role is not null and p_role not in ('super_admin', 'admin', 'editor') then
    raise exception 'invalid role' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.staff_roles sr
    where sr.user_id = caller and sr.staff_role = 'super_admin'
  ) then
    raise exception 'only a super admin can change roles'
      using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(1947280432, 934156);

  perform sr.user_id
  from public.staff_roles sr
  where sr.staff_role = 'super_admin'
  for update;

  select sr.staff_role into v_old_role
  from public.staff_roles sr
  where sr.user_id = p_user;

  select count(*) into v_super_admin_count
  from public.staff_roles sr
  where sr.staff_role = 'super_admin';

  if v_old_role = 'super_admin'
     and p_role is distinct from 'super_admin'
     and v_super_admin_count <= 1 then
    raise exception 'cannot remove the last super admin'
      using errcode = '23514';
  end if;

  if p_role is null then
    delete from public.staff_roles where user_id = p_user;
  else
    insert into public.staff_roles (user_id, staff_role, created_by)
    values (p_user, p_role, caller)
    on conflict (user_id) do update
      set staff_role = excluded.staff_role;
  end if;

  if p_role in ('super_admin', 'admin') then
    insert into public.user_roles (user_id, role)
    values (p_user, 'admin'::public.app_role)
    on conflict (user_id) do update
      set role = 'admin'::public.app_role;
  else
    update public.user_roles
       set role = 'user'::public.app_role
     where user_id = p_user
       and role = 'admin'::public.app_role;
  end if;

  insert into public.activity_logs
    (actor_id, action, target_type, target_id, details)
  values
    (caller, 'staff_role_changed', 'user', p_user::text,
     jsonb_build_object('old_role', v_old_role, 'new_role', p_role));
end;
$function$;

create or replace function public.admin_set_staff_role(p_user uuid, p_role text)
returns void
language sql
security invoker
set search_path to ''
as $function$
  select private.admin_set_staff_role($1, $2);
$function$;

grant usage on schema private to authenticated;
revoke all on function private.admin_set_staff_role(uuid, text) from public, anon;
grant execute on function private.admin_set_staff_role(uuid, text) to authenticated;
revoke all on function public.admin_set_staff_role(uuid, text) from public, anon;
grant execute on function public.admin_set_staff_role(uuid, text) to authenticated;

revoke insert, update, delete on table public.staff_roles from public, anon, authenticated;
revoke insert, update, delete on table public.user_roles from public, anon, authenticated;

alter table public.products enable row level security;

drop policy if exists "Admin manages products" on public.products;
drop policy if exists "Admins can create products" on public.products;
drop policy if exists "Admins can read products" on public.products;
drop policy if exists "Admins can update products" on public.products;
drop policy if exists "Public can resolve products with active affiliate links" on public.products;
drop policy if exists "Restrict products to published rows or admins" on public.products;

create policy "Public can read published products"
on public.products
for select
to anon, authenticated
using (
  status = 'published'::public.content_status
  and is_published
  and archived_at is null
  and commerce_mode is not null
);

create policy "Staff with manage_products can manage products"
on public.products
for all
to authenticated
using ((select public.has_permission('manage_products')))
with check ((select public.has_permission('manage_products')));
