-- Buyer requests are private by default. Public summaries require explicit user consent and admin approval.
create or replace function public.layan_guest_submit_buyer(
  p_id uuid, p_payload jsonb, p_fingerprint_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_consent boolean := false;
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

  if p_payload ? 'public_listing_consent'
     and jsonb_typeof(p_payload->'public_listing_consent') <> 'boolean' then
    raise exception 'موافقة النشر يجب أن تكون اختيارًا صريحًا' using errcode='22023';
  end if;
  v_consent := coalesce((p_payload->>'public_listing_consent')::boolean, false);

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
    v_consent,
    case when v_consent then now() else null end
  )
  on conflict (id) do nothing;

  -- Deliberately do not create a public publication here.
  -- The admin publication RPC is the only path that can publish a consented summary.
  return p_id;
end
$function$;

revoke all on function public.layan_guest_submit_buyer(uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.layan_guest_submit_buyer(uuid,jsonb,text) to service_role;

-- Hide legacy automatic publications that have no recorded explicit consent.
update private.guest_buyer_publications p
   set status='closed',
       reviewed_at=now(),
       review_note='تم إخفاء الملخص لعدم وجود موافقة صريحة على النشر'
  from private.guest_buyer_requests r
 where r.id=p.request_id
   and r.public_listing_consent is not true
   and p.status='published';

notify pgrst, 'reload schema';
