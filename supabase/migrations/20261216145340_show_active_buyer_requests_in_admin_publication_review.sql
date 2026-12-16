create or replace function public.layan_admin_list_guest_buyer_publication_candidates(p_limit integer default 100)
returns table(
  id uuid,
  payload jsonb,
  public_listing_consent boolean,
  publication_status text,
  created_at timestamp with time zone,
  review_note text
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if auth.uid() is null or not private.layan_is_admin() then
    raise exception 'هذا الإجراء متاح لإدارة أسيوط عقار فقط' using errcode='42501';
  end if;

  return query
  select
    r.id,
    r.payload,
    r.public_listing_consent,
    coalesce(p.status, 'not_submitted'),
    r.created_at,
    p.review_note
  from private.guest_buyer_requests r
  left join private.guest_buyer_publications p on p.request_id = r.id
  where r.status in ('pending', 'contacted')
  order by r.created_at desc
  limit greatest(1, least(coalesce(p_limit, 100), 200));
end
$function$;
