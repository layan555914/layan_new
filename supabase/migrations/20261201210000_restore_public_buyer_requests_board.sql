-- Restore the public buyer-request board schema on preview databases.
-- No production data is copied. Private contact details remain inaccessible to public roles.

create table if not exists private.guest_buyer_requests (
  id uuid primary key,
  payload jsonb not null,
  contact_name text not null,
  contact_phone text not null,
  fingerprint_hash text not null check (fingerprint_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending','contacted','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text
);
create index if not exists guest_buyer_requests_pending
  on private.guest_buyer_requests (created_at desc) where status='pending';
alter table private.guest_buyer_requests
  add column if not exists public_listing_consent boolean not null default false,
  add column if not exists public_listing_consent_at timestamptz;
alter table private.guest_buyer_requests enable row level security;
revoke all on private.guest_buyer_requests from public, anon, authenticated, service_role;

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
alter table private.guest_buyer_publications enable row level security;
revoke all on private.guest_buyer_publications from public, anon, authenticated;
grant all on private.guest_buyer_publications to service_role;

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
alter table private.guest_buyer_offers enable row level security;
revoke all on private.guest_buyer_offers from public, anon, authenticated;
grant all on private.guest_buyer_offers to service_role;

create or replace function public.layan_guest_list_public_buyer_requests(p_limit integer default 50)
returns table(
  id uuid, property_type text, request_purpose text,
  city text, area text, created_at timestamptz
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
revoke all on function public.layan_guest_list_public_buyer_requests(integer) from public;
grant execute on function public.layan_guest_list_public_buyer_requests(integer) to anon, authenticated;

notify pgrst, 'reload schema';
