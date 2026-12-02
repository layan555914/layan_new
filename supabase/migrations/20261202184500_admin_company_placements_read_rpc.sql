-- Admin-only company placement reads use a private SECURITY DEFINER helper
-- behind a public SECURITY INVOKER RPC facade. No direct table grants are added.
create or replace function private.layan_admin_company_profiles_for_placements()
returns table (
  id uuid,
  company_name text,
  category text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.layan_is_admin() then
    raise exception 'غير مصرح: يلزم حساب إدارة معتمد'
      using errcode = '42501';
  end if;

  return query
  select cp.id, cp.company_name, cp.category, cp.status, cp.created_at
  from public.company_profiles as cp
  where cp.status = 'active'
  order by cp.created_at desc
  limit 500;
end;
$function$;

grant usage on schema private to authenticated;
revoke all on function private.layan_admin_company_profiles_for_placements() from public, anon, authenticated;
grant execute on function private.layan_admin_company_profiles_for_placements() to authenticated;

create or replace function public.layan_admin_company_profiles_for_placements()
returns table (
  id uuid,
  company_name text,
  category text,
  status text,
  created_at timestamptz
)
language sql
security invoker
set search_path = ''
as $function$
  select * from private.layan_admin_company_profiles_for_placements();
$function$;

revoke all on function public.layan_admin_company_profiles_for_placements() from public, anon, authenticated;
grant execute on function public.layan_admin_company_profiles_for_placements() to authenticated;
