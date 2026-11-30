-- Automatically publish a safe summary for each newly submitted guest buyer request.
-- The private source record and public summary are written in one transaction.
create or replace function public.layan_guest_submit_buyer(
  p_id uuid, p_payload jsonb, p_fingerprint_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_inserted integer;
  v_purpose text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Guest requests must pass through the intake service' using errcode='42501';
  end if;
  if p_id is null
     or jsonb_typeof(p_payload) <> 'object'
     or length(trim(coalesce(p_payload->>'contact_name',''))) < 2
     or length(trim(coalesce(p_payload->>'contact_name',''))) > 120
     or coalesce(p_payload->>'contact_phone','') !~ '^[0-9+() -]{7,20}$'
     or length(coalesce(p_payload->>'notes','')) > 500
     or length(coalesce(p_fingerprint_hash,'')) <> 64
     or p_fingerprint_hash ~ '[^0-9a-f]' then
    raise exception 'بيانات طلب البحث غير مكتملة أو غير صالحة' using errcode='22023';
  end if;

  insert into private.guest_buyer_requests(
    id,payload,contact_name,contact_phone,fingerprint_hash,
    public_listing_consent,public_listing_consent_at
  )
  values(
    p_id,
    p_payload - 'owner_id' - 'status' - 'notifications_enabled' - 'all_notifications_enabled'
      - 'contact_name' - 'contact_phone',
    trim(p_payload->>'contact_name'),
    regexp_replace(p_payload->>'contact_phone', E'\\s', '', 'g'),
    p_fingerprint_hash,
    false,
    null
  )
  on conflict (id) do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted = 1 then
    v_purpose := coalesce(
      substring(coalesce(p_payload->>'notes','') from 'الغرض من العقار: (شراء|إيجار|تمليك بالتقسيط|تنازل)'),
      'شراء'
    );

    insert into private.guest_buyer_publications(
      request_id,status,public_payload
    )
    values(
      p_id,
      'published',
      jsonb_build_object(
        'property_type',coalesce(nullif(left(p_payload->>'property_type',80),''),'أي نوع'),
        'request_purpose',v_purpose,
        'city',nullif(left(coalesce(p_payload->>'city',''),100),''),
        'area',nullif(left(coalesce(p_payload->>'area',''),100),'')
      )
    )
    on conflict (request_id) do nothing;
  end if;

  return p_id;
end
$function$;

revoke all on function public.layan_guest_submit_buyer(uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.layan_guest_submit_buyer(uuid,jsonb,text) to service_role;


create or replace function public.layan_admin_list_guest_buyer_requests_with_publication(p_limit integer default 100)
returns table(
  id uuid, payload jsonb, contact_name text, contact_phone text,
  status text, created_at timestamptz, review_note text, publication_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.layan_is_admin() then
    raise exception 'هذا الإجراء متاح لإدارة أسيوط عقار فقط' using errcode='42501';
  end if;
  return query
  select r.id,r.payload,r.contact_name,r.contact_phone,r.status,r.created_at,r.review_note,
         coalesce(p.status,'not_published')
    from private.guest_buyer_requests r
    left join private.guest_buyer_publications p on p.request_id=r.id
   where r.status='pending'
   order by r.created_at desc
   limit greatest(1,least(coalesce(p_limit,100),200));
end
$function$;

revoke all on function public.layan_admin_list_guest_buyer_requests_with_publication(integer) from public, anon;
grant execute on function public.layan_admin_list_guest_buyer_requests_with_publication(integer) to authenticated;
