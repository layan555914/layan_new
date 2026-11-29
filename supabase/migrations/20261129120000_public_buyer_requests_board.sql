-- Public buyer-request board: private source records, consent-gated publication, private responses.
-- Existing requests remain private; only explicitly consented and admin-approved summaries can be listed.
alter table private.guest_buyer_requests
  add column if not exists public_listing_consent boolean not null default false,
  add column if not exists public_listing_consent_at timestamptz;

create table if not exists private.guest_buyer_publications (
  request_id uuid primary key references private.guest_buyer_requests(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','published','closed','rejected')),
  public_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text,
  constraint guest_buyer_public_payload_object check (jsonb_typeof(public_payload) = 'object')
);
create index if not exists guest_buyer_publications_status_created_idx
  on private.guest_buyer_publications(status, created_at desc);

create table if not exists private.guest_buyer_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references private.guest_buyer_publications(request_id) on delete cascade,
  payload jsonb not null,
  contact_name text not null,
  contact_phone text not null,
  fingerprint_hash text not null,
  status text not null default 'pending' check (status in ('pending','contacted','accepted','rejected','closed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text,
  constraint guest_buyer_offer_payload_object check (jsonb_typeof(payload) = 'object')
);
create index if not exists guest_buyer_offers_request_status_created_idx
  on private.guest_buyer_offers(request_id, status, created_at desc);

alter table private.guest_buyer_publications enable row level security;
alter table private.guest_buyer_offers enable row level security;
revoke all on private.guest_buyer_publications from anon, authenticated, public;
revoke all on private.guest_buyer_offers from anon, authenticated, public;
grant all on private.guest_buyer_publications to service_role;
grant all on private.guest_buyer_offers to service_role;


-- Preserve the visitor's explicit opt-in when the existing guest intake RPC stores the request.
create or replace function public.layan_guest_submit_buyer(p_id uuid, p_payload jsonb, p_fingerprint_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  consent boolean := coalesce((p_payload->>'public_listing_consent')::boolean,false);
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Guest requests must pass through the intake service' using errcode='42501';
  end if;
  if jsonb_typeof(p_payload) <> 'object'
     or length(trim(coalesce(p_payload->>'contact_name',''))) < 2
     or length(trim(coalesce(p_payload->>'contact_name',''))) > 120
     or coalesce(p_payload->>'contact_phone','') !~ '^[0-9+() -]{7,20}(p_limit integer default 50)
returns table(
  id uuid,
  property_type text,
  request_purpose text,
  city text,
  area text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $function$
  select p.request_id,
         coalesce(p.public_payload->>'property_type','أي نوع'),
         coalesce(p.public_payload->>'request_purpose','شراء'),
         nullif(p.public_payload->>'city',''),
         nullif(p.public_payload->>'area',''),
         p.created_at
    from private.guest_buyer_publications p
   where p.status='published'
   order by p.created_at desc
   limit greatest(1,least(coalesce(p_limit,50),100));
$function$;


create or replace function public.layan_admin_list_guest_buyer_publication_candidates(p_limit integer default 100)
returns table(
  id uuid, payload jsonb, public_listing_consent boolean,
  publication_status text, created_at timestamptz, review_note text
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
  select r.id,r.payload,r.public_listing_consent,
         coalesce(p.status,'not_submitted'),r.created_at,p.review_note
    from private.guest_buyer_requests r
    left join private.guest_buyer_publications p on p.request_id=r.id
   where r.public_listing_consent is true
   order by r.created_at desc
   limit greatest(1,least(coalesce(p_limit,100),200));
end
$function$;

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
      'request_purpose',coalesce(substring(coalesce(r.payload->>'notes','') from 'الغرض من العقار: (شراء|إيجار|تمليك بالتقسيط|تنازل)'), 'شراء'),
      'city',nullif(left(coalesce(r.payload->>'city',''),100),''),
      'area',nullif(left(coalesce(r.payload->>'area',''),100),'')
    ),
    now(),auth.uid(),left(p_note,300)
  )
  on conflict (request_id) do update
    set status='published',
        public_payload=excluded.public_payload,
        reviewed_at=now(),
        reviewed_by=auth.uid(),
        review_note=left(p_note,300);
  return true;
end
$function$;

create or replace function public.layan_admin_unpublish_guest_buyer_request(p_id uuid, p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.layan_is_admin() then
    raise exception 'هذا الإجراء متاح لإدارة أسيوط عقار فقط' using errcode='42501';
  end if;
  update private.guest_buyer_publications
     set status='closed', reviewed_at=now(), reviewed_by=auth.uid(), review_note=left(p_note,300)
   where request_id=p_id and status='published';
  if not found then raise exception 'الطلب المنشور غير موجود' using errcode='P0002'; end if;
  return true;
end
$function$;

create or replace function public.layan_guest_submit_buyer_offer(
  p_id uuid, p_request_id uuid, p_payload jsonb, p_fingerprint_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'عروض الطلبات يجب أن تمر عبر خدمة الاستقبال' using errcode='42501';
  end if;
  if jsonb_typeof(p_payload)<>'object'
     or length(trim(coalesce(p_payload->>'contact_name','')))<2
     or length(trim(coalesce(p_payload->>'contact_name','')))>120
     or coalesce(p_payload->>'contact_phone','') !~ '^[0-9+() -]{7,20}$'
     or length(coalesce(p_payload->>'title',''))>180
     or length(coalesce(p_payload->>'details',''))>1000
     or p_fingerprint_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'بيانات العرض غير مكتملة أو غير صالحة' using errcode='22023';
  end if;
  if not exists(select 1 from private.guest_buyer_publications where request_id=p_request_id and status='published') then
    raise exception 'الطلب غير متاح لاستقبال العروض' using errcode='P0002';
  end if;
  insert into private.guest_buyer_offers(id,request_id,payload,contact_name,contact_phone,fingerprint_hash)
  values(
    p_id,p_request_id,
    p_payload-'contact_name'-'contact_phone',
    trim(p_payload->>'contact_name'),
    regexp_replace(p_payload->>'contact_phone','\\s','','g'),
    p_fingerprint_hash
  ) on conflict(id) do nothing;
  return p_id;
end
$function$;

create or replace function public.layan_admin_list_guest_buyer_offers(p_limit integer default 100)
returns table(
  id uuid, request_id uuid, payload jsonb, contact_name text, contact_phone text,
  status text, created_at timestamptz, review_note text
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
  select o.id,o.request_id,o.payload,o.contact_name,o.contact_phone,o.status,o.created_at,o.review_note
    from private.guest_buyer_offers o
   where o.status='pending'
   order by o.created_at desc
   limit greatest(1,least(coalesce(p_limit,100),200));
end
$function$;

create or replace function public.layan_admin_review_guest_buyer_offer(p_id uuid,p_status text,p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.layan_is_admin()
     or p_status not in ('contacted','accepted','rejected','closed') then
    raise exception 'مراجعة العرض غير مسموحة' using errcode='42501';
  end if;
  update private.guest_buyer_offers
     set status=p_status,reviewed_at=now(),reviewed_by=auth.uid(),review_note=left(p_note,300)
   where id=p_id and status='pending';
  if not found then raise exception 'العرض غير موجود أو تمت مراجعته بالفعل' using errcode='P0002'; end if;
  return true;
end
$function$;

revoke all on function public.layan_guest_list_public_buyer_requests(integer) from public;
grant execute on function public.layan_guest_list_public_buyer_requests(integer) to anon, authenticated;
revoke all on function public.layan_admin_list_guest_buyer_publication_candidates(integer) from public, anon;\ngrant execute on function public.layan_admin_list_guest_buyer_publication_candidates(integer) to authenticated;\nrevoke all on function public.layan_admin_publish_guest_buyer_request(uuid,text) from public, anon;
grant execute on function public.layan_admin_publish_guest_buyer_request(uuid,text) to authenticated;
revoke all on function public.layan_admin_unpublish_guest_buyer_request(uuid,text) from public, anon;
grant execute on function public.layan_admin_unpublish_guest_buyer_request(uuid,text) to authenticated;
revoke all on function public.layan_guest_submit_buyer_offer(uuid,uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.layan_guest_submit_buyer_offer(uuid,uuid,jsonb,text) to service_role;
revoke all on function public.layan_admin_list_guest_buyer_offers(integer) from public, anon;
grant execute on function public.layan_admin_list_guest_buyer_offers(integer) to authenticated;
revoke all on function public.layan_admin_review_guest_buyer_offer(uuid,text,text) from public, anon;
grant execute on function public.layan_admin_review_guest_buyer_offer(uuid,text,text) to authenticated;

     or length(coalesce(p_payload->>'notes','')) > 500
     or p_fingerprint_hash !~ '^[0-9a-f]{64}(p_limit integer default 50)
returns table(
  id uuid,
  property_type text,
  request_purpose text,
  city text,
  area text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $function$
  select p.request_id,
         coalesce(p.public_payload->>'property_type','أي نوع'),
         coalesce(p.public_payload->>'request_purpose','شراء'),
         nullif(p.public_payload->>'city',''),
         nullif(p.public_payload->>'area',''),
         p.created_at
    from private.guest_buyer_publications p
   where p.status='published'
   order by p.created_at desc
   limit greatest(1,least(coalesce(p_limit,50),100));
$function$;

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
      'request_purpose',coalesce(nullif(r.payload->>'request_purpose',''),'شراء'),
      'city',nullif(left(coalesce(r.payload->>'city',''),100),''),
      'area',nullif(left(coalesce(r.payload->>'area',''),100),'')
    ),
    now(),auth.uid(),left(p_note,300)
  )
  on conflict (request_id) do update
    set status='published',
        public_payload=excluded.public_payload,
        reviewed_at=now(),
        reviewed_by=auth.uid(),
        review_note=left(p_note,300);
  return true;
end
$function$;

create or replace function public.layan_admin_unpublish_guest_buyer_request(p_id uuid, p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.layan_is_admin() then
    raise exception 'هذا الإجراء متاح لإدارة أسيوط عقار فقط' using errcode='42501';
  end if;
  update private.guest_buyer_publications
     set status='closed', reviewed_at=now(), reviewed_by=auth.uid(), review_note=left(p_note,300)
   where request_id=p_id and status='published';
  if not found then raise exception 'الطلب المنشور غير موجود' using errcode='P0002'; end if;
  return true;
end
$function$;

create or replace function public.layan_guest_submit_buyer_offer(
  p_id uuid, p_request_id uuid, p_payload jsonb, p_fingerprint_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'عروض الطلبات يجب أن تمر عبر خدمة الاستقبال' using errcode='42501';
  end if;
  if jsonb_typeof(p_payload)<>'object'
     or length(trim(coalesce(p_payload->>'contact_name','')))<2
     or length(trim(coalesce(p_payload->>'contact_name','')))>120
     or coalesce(p_payload->>'contact_phone','') !~ '^[0-9+() -]{7,20}$'
     or length(coalesce(p_payload->>'title',''))>180
     or length(coalesce(p_payload->>'details',''))>1000
     or p_fingerprint_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'بيانات العرض غير مكتملة أو غير صالحة' using errcode='22023';
  end if;
  if not exists(select 1 from private.guest_buyer_publications where request_id=p_request_id and status='published') then
    raise exception 'الطلب غير متاح لاستقبال العروض' using errcode='P0002';
  end if;
  insert into private.guest_buyer_offers(id,request_id,payload,contact_name,contact_phone,fingerprint_hash)
  values(
    p_id,p_request_id,
    p_payload-'contact_name'-'contact_phone',
    trim(p_payload->>'contact_name'),
    regexp_replace(p_payload->>'contact_phone','\\s','','g'),
    p_fingerprint_hash
  ) on conflict(id) do nothing;
  return p_id;
end
$function$;

create or replace function public.layan_admin_list_guest_buyer_offers(p_limit integer default 100)
returns table(
  id uuid, request_id uuid, payload jsonb, contact_name text, contact_phone text,
  status text, created_at timestamptz, review_note text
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
  select o.id,o.request_id,o.payload,o.contact_name,o.contact_phone,o.status,o.created_at,o.review_note
    from private.guest_buyer_offers o
   where o.status='pending'
   order by o.created_at desc
   limit greatest(1,least(coalesce(p_limit,100),200));
end
$function$;

create or replace function public.layan_admin_review_guest_buyer_offer(p_id uuid,p_status text,p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.layan_is_admin()
     or p_status not in ('contacted','accepted','rejected','closed') then
    raise exception 'مراجعة العرض غير مسموحة' using errcode='42501';
  end if;
  update private.guest_buyer_offers
     set status=p_status,reviewed_at=now(),reviewed_by=auth.uid(),review_note=left(p_note,300)
   where id=p_id and status='pending';
  if not found then raise exception 'العرض غير موجود أو تمت مراجعته بالفعل' using errcode='P0002'; end if;
  return true;
end
$function$;

revoke all on function public.layan_guest_list_public_buyer_requests(integer) from public;
grant execute on function public.layan_guest_list_public_buyer_requests(integer) to anon, authenticated;
revoke all on function public.layan_admin_publish_guest_buyer_request(uuid,text) from public, anon;
grant execute on function public.layan_admin_publish_guest_buyer_request(uuid,text) to authenticated;
revoke all on function public.layan_admin_unpublish_guest_buyer_request(uuid,text) from public, anon;
grant execute on function public.layan_admin_unpublish_guest_buyer_request(uuid,text) to authenticated;
revoke all on function public.layan_guest_submit_buyer_offer(uuid,uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.layan_guest_submit_buyer_offer(uuid,uuid,jsonb,text) to service_role;
revoke all on function public.layan_admin_list_guest_buyer_offers(integer) from public, anon;
grant execute on function public.layan_admin_list_guest_buyer_offers(integer) to authenticated;
revoke all on function public.layan_admin_review_guest_buyer_offer(uuid,text,text) from public, anon;
grant execute on function public.layan_admin_review_guest_buyer_offer(uuid,text,text) to authenticated;
 then
    raise exception 'بيانات طلب البحث غير مكتملة أو غير صالحة' using errcode='22023';
  end if;
  insert into private.guest_buyer_requests(
    id,payload,contact_name,contact_phone,fingerprint_hash,
    public_listing_consent,public_listing_consent_at
  )
  values(
    p_id,
    p_payload - 'owner_id' - 'status' - 'notifications_enabled' - 'all_notifications_enabled',
    trim(p_payload->>'contact_name'),
    regexp_replace(p_payload->>'contact_phone','\\s','','g'),
    p_fingerprint_hash,
    consent,
    case when consent then now() else null end
  ) on conflict (id) do nothing;
  return p_id;
end
$function$;

create or replace function public.layan_guest_list_public_buyer_requests(p_limit integer default 50)
returns table(
  id uuid,
  property_type text,
  request_purpose text,
  city text,
  area text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $function$
  select p.request_id,
         coalesce(p.public_payload->>'property_type','أي نوع'),
         coalesce(p.public_payload->>'request_purpose','شراء'),
         nullif(p.public_payload->>'city',''),
         nullif(p.public_payload->>'area',''),
         p.created_at
    from private.guest_buyer_publications p
   where p.status='published'
   order by p.created_at desc
   limit greatest(1,least(coalesce(p_limit,50),100));
$function$;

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
      'request_purpose',coalesce(nullif(r.payload->>'request_purpose',''),'شراء'),
      'city',nullif(left(coalesce(r.payload->>'city',''),100),''),
      'area',nullif(left(coalesce(r.payload->>'area',''),100),'')
    ),
    now(),auth.uid(),left(p_note,300)
  )
  on conflict (request_id) do update
    set status='published',
        public_payload=excluded.public_payload,
        reviewed_at=now(),
        reviewed_by=auth.uid(),
        review_note=left(p_note,300);
  return true;
end
$function$;

create or replace function public.layan_admin_unpublish_guest_buyer_request(p_id uuid, p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.layan_is_admin() then
    raise exception 'هذا الإجراء متاح لإدارة أسيوط عقار فقط' using errcode='42501';
  end if;
  update private.guest_buyer_publications
     set status='closed', reviewed_at=now(), reviewed_by=auth.uid(), review_note=left(p_note,300)
   where request_id=p_id and status='published';
  if not found then raise exception 'الطلب المنشور غير موجود' using errcode='P0002'; end if;
  return true;
end
$function$;

create or replace function public.layan_guest_submit_buyer_offer(
  p_id uuid, p_request_id uuid, p_payload jsonb, p_fingerprint_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'عروض الطلبات يجب أن تمر عبر خدمة الاستقبال' using errcode='42501';
  end if;
  if jsonb_typeof(p_payload)<>'object'
     or length(trim(coalesce(p_payload->>'contact_name','')))<2
     or length(trim(coalesce(p_payload->>'contact_name','')))>120
     or coalesce(p_payload->>'contact_phone','') !~ '^[0-9+() -]{7,20}$'
     or length(coalesce(p_payload->>'title',''))>180
     or length(coalesce(p_payload->>'details',''))>1000
     or p_fingerprint_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'بيانات العرض غير مكتملة أو غير صالحة' using errcode='22023';
  end if;
  if not exists(select 1 from private.guest_buyer_publications where request_id=p_request_id and status='published') then
    raise exception 'الطلب غير متاح لاستقبال العروض' using errcode='P0002';
  end if;
  insert into private.guest_buyer_offers(id,request_id,payload,contact_name,contact_phone,fingerprint_hash)
  values(
    p_id,p_request_id,
    p_payload-'contact_name'-'contact_phone',
    trim(p_payload->>'contact_name'),
    regexp_replace(p_payload->>'contact_phone','\\s','','g'),
    p_fingerprint_hash
  ) on conflict(id) do nothing;
  return p_id;
end
$function$;

create or replace function public.layan_admin_list_guest_buyer_offers(p_limit integer default 100)
returns table(
  id uuid, request_id uuid, payload jsonb, contact_name text, contact_phone text,
  status text, created_at timestamptz, review_note text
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
  select o.id,o.request_id,o.payload,o.contact_name,o.contact_phone,o.status,o.created_at,o.review_note
    from private.guest_buyer_offers o
   where o.status='pending'
   order by o.created_at desc
   limit greatest(1,least(coalesce(p_limit,100),200));
end
$function$;

create or replace function public.layan_admin_review_guest_buyer_offer(p_id uuid,p_status text,p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not private.layan_is_admin()
     or p_status not in ('contacted','accepted','rejected','closed') then
    raise exception 'مراجعة العرض غير مسموحة' using errcode='42501';
  end if;
  update private.guest_buyer_offers
     set status=p_status,reviewed_at=now(),reviewed_by=auth.uid(),review_note=left(p_note,300)
   where id=p_id and status='pending';
  if not found then raise exception 'العرض غير موجود أو تمت مراجعته بالفعل' using errcode='P0002'; end if;
  return true;
end
$function$;

revoke all on function public.layan_guest_list_public_buyer_requests(integer) from public;
grant execute on function public.layan_guest_list_public_buyer_requests(integer) to anon, authenticated;
revoke all on function public.layan_admin_publish_guest_buyer_request(uuid,text) from public, anon;
grant execute on function public.layan_admin_publish_guest_buyer_request(uuid,text) to authenticated;
revoke all on function public.layan_admin_unpublish_guest_buyer_request(uuid,text) from public, anon;
grant execute on function public.layan_admin_unpublish_guest_buyer_request(uuid,text) to authenticated;
revoke all on function public.layan_guest_submit_buyer_offer(uuid,uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.layan_guest_submit_buyer_offer(uuid,uuid,jsonb,text) to service_role;
revoke all on function public.layan_admin_list_guest_buyer_offers(integer) from public, anon;
grant execute on function public.layan_admin_list_guest_buyer_offers(integer) to authenticated;
revoke all on function public.layan_admin_review_guest_buyer_offer(uuid,text,text) from public, anon;
grant execute on function public.layan_admin_review_guest_buyer_offer(uuid,text,text) to authenticated;
