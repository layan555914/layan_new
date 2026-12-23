-- Recognize exchange as a first-class buyer request purpose when publishing approved summaries.
create or replace function public.layan_admin_publish_guest_buyer_request(p_id uuid, p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r private.guest_buyer_requests%rowtype;
begin
  if auth.uid() is null or not private.layan_is_admin() then
    raise exception 'هذا الإجراء متاح لإدارة أسيوط عقار فقط' using errcode='42501';
  end if;
  select * into r from private.guest_buyer_requests where id=p_id for update;
  if not found then raise exception 'طلب الباحث غير موجود' using errcode='P0002'; end if;
  if r.public_listing_consent is distinct from true then
    raise exception 'لم يوافق صاحب الطلب على عرض ملخص طلبه للعامة' using errcode='42501';
  end if;
  insert into private.guest_buyer_publications(request_id,status,public_payload,reviewed_at,reviewed_by,review_note)
  values (
    r.id,
    'published',
    jsonb_build_object(
      'property_type',coalesce(nullif(r.payload->>'property_type',''),'أي نوع'),
      'request_purpose',coalesce(substring(coalesce(r.payload->>'notes','') from 'الغرض من العقار: (شراء|إيجار|تمليك بالتقسيط|تنازل|استبدال)'), 'شراء'),
      'city',nullif(left(coalesce(r.payload->>'city',''),100),''),
      'area',nullif(left(coalesce(r.payload->>'area',''),100),'')
    ),
    now(),auth.uid(),left(p_note,300)
  )
  on conflict (request_id) do update
    set status='published', public_payload=excluded.public_payload,
        reviewed_at=now(), reviewed_by=auth.uid(), review_note=left(p_note,300);
  return true;
end
$function$;

revoke all on function public.layan_admin_publish_guest_buyer_request(uuid,text) from public, anon;
grant execute on function public.layan_admin_publish_guest_buyer_request(uuid,text) to authenticated;
