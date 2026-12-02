-- Allow the published-content workspace to list active company profiles without
-- giving the browser direct SELECT access to private company profile columns.
create or replace function public.layan_admin_company_profiles_for_placements()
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

revoke all on function public.layan_admin_company_profiles_for_placements()
  from public, anon, authenticated;
grant execute on function public.layan_admin_company_profiles_for_placements()
  to authenticated;
