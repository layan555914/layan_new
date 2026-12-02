-- Unified placements for organic content in ASYUT AQAR.
-- Sponsored ads and official sponsors keep their existing, public-facing placement contracts.
-- This migration is intended for isolated rehearsal first; do not apply to Production without approval.

create table if not exists public.content_placements (
  id uuid primary key default gen_random_uuid(),
  placement_key text not null check (placement_key in (
    'home_properties',
    'offers',
    'marketplace',
    'featured_properties',
    'featured_services',
    'company_directory',
    'marketplace_profiles',
    'directory_entities',
    'directory_projects',
    'directory_areas',
    'directory_opportunities'
  )),
  property_offer_id bigint references public.property_offers(id) on delete cascade,
  marketplace_listing_id uuid references public.marketplace_listings(id) on delete cascade,
  company_profile_id uuid references public.company_profiles(id) on delete cascade,
  directory_entity_id uuid references public.directory_entities(id) on delete cascade,
  directory_project_id uuid references public.directory_projects(id) on delete cascade,
  directory_area_id uuid references public.directory_areas(id) on delete cascade,
  directory_opportunity_id uuid references public.directory_opportunities(id) on delete cascade,
  sort_order integer not null default 0 check (sort_order between -100000 and 100000),
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  is_highlighted boolean not null default false,
  highlight_until timestamptz,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint content_placements_exactly_one_target check (
    num_nonnulls(
      property_offer_id,
      marketplace_listing_id,
      company_profile_id,
      directory_entity_id,
      directory_project_id,
      directory_area_id,
      directory_opportunity_id
    ) = 1
  ),
  constraint content_placements_target_placement_match check (
    (property_offer_id is not null and placement_key in ('home_properties','offers','featured_properties'))
    or (marketplace_listing_id is not null and placement_key in ('marketplace','featured_services'))
    or (company_profile_id is not null and placement_key = 'company_directory')
    or (directory_entity_id is not null and placement_key in ('company_directory','marketplace_profiles','directory_entities'))
    or (directory_project_id is not null and placement_key = 'directory_projects')
    or (directory_area_id is not null and placement_key = 'directory_areas')
    or (directory_opportunity_id is not null and placement_key = 'directory_opportunities')
  ),
  constraint content_placements_publication_dates_check check (
    starts_at is null or ends_at is null or ends_at > starts_at
  )
);

create unique index if not exists content_placements_property_offer_key
  on public.content_placements(property_offer_id, placement_key)
  where property_offer_id is not null;
create unique index if not exists content_placements_marketplace_listing_key
  on public.content_placements(marketplace_listing_id, placement_key)
  where marketplace_listing_id is not null;
create unique index if not exists content_placements_company_profile_key
  on public.content_placements(company_profile_id, placement_key)
  where company_profile_id is not null;
create unique index if not exists content_placements_directory_entity_key
  on public.content_placements(directory_entity_id, placement_key)
  where directory_entity_id is not null;
create unique index if not exists content_placements_directory_project_key
  on public.content_placements(directory_project_id, placement_key)
  where directory_project_id is not null;
create unique index if not exists content_placements_directory_area_key
  on public.content_placements(directory_area_id, placement_key)
  where directory_area_id is not null;
create unique index if not exists content_placements_directory_opportunity_key
  on public.content_placements(directory_opportunity_id, placement_key)
  where directory_opportunity_id is not null;
create index if not exists content_placements_public_order_idx
  on public.content_placements(placement_key, is_active, sort_order, created_at);
create index if not exists content_placements_public_window_idx
  on public.content_placements(placement_key, starts_at, ends_at)
  where is_active = true;

alter table public.content_placements enable row level security;

-- Supabase projects created after the Oct 30, 2026 Data API change need explicit grants.
revoke all on table public.content_placements from public, anon, authenticated;
grant select (
  placement_key,
  property_offer_id,
  marketplace_listing_id,
  company_profile_id,
  directory_entity_id,
  directory_project_id,
  directory_area_id,
  directory_opportunity_id,
  sort_order,
  is_active,
  starts_at,
  ends_at,
  is_highlighted,
  highlight_until,
  updated_at
) on table public.content_placements to anon, authenticated;
grant insert, update, delete on table public.content_placements to authenticated;

drop policy if exists content_placements_public_read on public.content_placements;
create policy content_placements_public_read
  on public.content_placements
  for select
  to anon, authenticated
  using (
    (
      (property_offer_id is not null and exists (
        select 1 from public.property_offers p
        where p.id = content_placements.property_offer_id
          and p.status = 'available'
      ))
      or
      (marketplace_listing_id is not null and exists (
        select 1 from public.marketplace_listings m
        where m.id = content_placements.marketplace_listing_id
          and m.status = 'approved'
      ))
      or
      (company_profile_id is not null and exists (
        select 1 from public.company_profiles c
        where c.id = content_placements.company_profile_id
          and c.status = 'active'
      ))
      or
      (directory_entity_id is not null and exists (
        select 1 from public.directory_entities e
        where e.id = content_placements.directory_entity_id
          and e.public_visible = true
          and e.verification_status = 'published'
      ))
      or
      (directory_project_id is not null and exists (
        select 1 from public.directory_projects p
        where p.id = content_placements.directory_project_id
          and p.public_visible = true
          and p.verification_status = 'published'
      ))
      or
      (directory_area_id is not null and exists (
        select 1 from public.directory_areas a
        where a.id = content_placements.directory_area_id
          and a.is_active = true
          and a.public_visible = true
          and a.verification_status = 'published'
      ))
      or
      (directory_opportunity_id is not null and exists (
        select 1 from public.directory_opportunities o
        where o.id = content_placements.directory_opportunity_id
          and o.public_visible = true
          and o.verification_status = 'published'
      ))
    )
  );

drop policy if exists content_placements_admin_all on public.content_placements;
create policy content_placements_admin_all
  on public.content_placements
  for all
  to authenticated
  using (private.layan_is_admin())
  with check (private.layan_is_admin());

-- Active placements may only be created or re-enabled for currently published content.
-- Existing placements remain editable after a source is unpublished so an admin can clean them up;
-- public RLS hides them immediately until the source is published again.
create or replace function public.content_placements_validate_target()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_public boolean := false;
begin
  if not new.is_active then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.property_offer_id is not distinct from new.property_offer_id
       and old.marketplace_listing_id is not distinct from new.marketplace_listing_id
       and old.company_profile_id is not distinct from new.company_profile_id
       and old.directory_entity_id is not distinct from new.directory_entity_id
       and old.directory_project_id is not distinct from new.directory_project_id
       and old.directory_area_id is not distinct from new.directory_area_id
       and old.directory_opportunity_id is not distinct from new.directory_opportunity_id
       and old.is_active is not distinct from new.is_active then
      return new;
    end if;
  end if;

  if new.property_offer_id is not null then
    select exists(
      select 1 from public.property_offers p
      where p.id = new.property_offer_id and p.status = 'available'
    ) into v_public;
  elsif new.marketplace_listing_id is not null then
    select exists(
      select 1 from public.marketplace_listings m
      where m.id = new.marketplace_listing_id and m.status = 'approved'
    ) into v_public;
  elsif new.company_profile_id is not null then
    select exists(
      select 1 from public.company_profiles c
      where c.id = new.company_profile_id and c.status = 'active'
    ) into v_public;
  elsif new.directory_entity_id is not null then
    select exists(
      select 1 from public.directory_entities e
      where e.id = new.directory_entity_id
        and e.public_visible = true and e.verification_status = 'published'
    ) into v_public;
  elsif new.directory_project_id is not null then
    select exists(
      select 1 from public.directory_projects p
      where p.id = new.directory_project_id
        and p.public_visible = true and p.verification_status = 'published'
    ) into v_public;
  elsif new.directory_area_id is not null then
    select exists(
      select 1 from public.directory_areas a
      where a.id = new.directory_area_id
        and a.is_active = true and a.public_visible = true
        and a.verification_status = 'published'
    ) into v_public;
  elsif new.directory_opportunity_id is not null then
    select exists(
      select 1 from public.directory_opportunities o
      where o.id = new.directory_opportunity_id
        and o.public_visible = true and o.verification_status = 'published'
    ) into v_public;
  end if;

  if not v_public then
    raise exception 'لا يمكن إضافة موضع ظهور لمحتوى غير منشور أو غير موجود.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.content_placements_validate_target() from public, anon, authenticated;
grant execute on function public.content_placements_validate_target() to authenticated;

drop trigger if exists content_placements_validate_target on public.content_placements;
create trigger content_placements_validate_target
  before insert or update on public.content_placements
  for each row execute function public.content_placements_validate_target();

-- One transaction per save: remove the old set, then recreate exactly the selected placements.
-- RLS remains the authorization boundary because the RPC is SECURITY INVOKER.
create or replace function public.admin_save_content_placements(
  p_content_type text,
  p_content_id text,
  p_placements jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item jsonb;
  v_count integer := 0;
  v_id_text text := nullif(trim(coalesce(p_content_id, '')), '');
begin
  if auth.uid() is null or not private.layan_is_admin() then
    raise exception 'هذه العملية متاحة لمسؤول أسيوط عقار فقط.'
      using errcode = '42501';
  end if;

  if v_id_text is null then
    raise exception 'معرف المحتوى مطلوب.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_placements) is distinct from 'array' then
    raise exception 'قائمة أماكن الظهور غير صالحة.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_placements) > 11 then
    raise exception 'عدد أماكن الظهور يتجاوز الحد المسموح.' using errcode = '22023';
  end if;

  if p_content_type = 'property_offer' then
    update public.content_placements
    set is_active = false, updated_at = now()
    where property_offer_id = v_id_text::bigint;
    for v_item in select value from jsonb_array_elements(p_placements) loop
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'عنصر مكان الظهور غير صالح.' using errcode = '22023';
      end if;
      insert into public.content_placements(
        property_offer_id, placement_key, sort_order, is_active,
        starts_at, ends_at, is_highlighted, highlight_until
      ) values (
        v_id_text::bigint, v_item->>'placement_key',
        coalesce(nullif(v_item->>'sort_order','')::integer, 0),
        coalesce(nullif(v_item->>'is_active','')::boolean, true),
        nullif(v_item->>'starts_at','')::timestamptz,
        nullif(v_item->>'ends_at','')::timestamptz,
        coalesce(nullif(v_item->>'is_highlighted','')::boolean, false),
        nullif(v_item->>'highlight_until','')::timestamptz
      )
      on conflict (property_offer_id, placement_key) where property_offer_id is not null
      do update set
        sort_order = excluded.sort_order,
        is_active = excluded.is_active,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        is_highlighted = excluded.is_highlighted,
        highlight_until = excluded.highlight_until,
        updated_at = now();
      v_count := v_count + 1;
    end loop;
  elsif p_content_type = 'marketplace_listing' then
    update public.content_placements
    set is_active = false, updated_at = now()
    where marketplace_listing_id = v_id_text::uuid;
    for v_item in select value from jsonb_array_elements(p_placements) loop
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'عنصر مكان الظهور غير صالح.' using errcode = '22023';
      end if;
      insert into public.content_placements(
        marketplace_listing_id, placement_key, sort_order, is_active,
        starts_at, ends_at, is_highlighted, highlight_until
      ) values (
        v_id_text::uuid, v_item->>'placement_key',
        coalesce(nullif(v_item->>'sort_order','')::integer, 0),
        coalesce(nullif(v_item->>'is_active','')::boolean, true),
        nullif(v_item->>'starts_at','')::timestamptz,
        nullif(v_item->>'ends_at','')::timestamptz,
        coalesce(nullif(v_item->>'is_highlighted','')::boolean, false),
        nullif(v_item->>'highlight_until','')::timestamptz
      )
      on conflict (marketplace_listing_id, placement_key) where marketplace_listing_id is not null
      do update set
        sort_order = excluded.sort_order,
        is_active = excluded.is_active,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        is_highlighted = excluded.is_highlighted,
        highlight_until = excluded.highlight_until,
        updated_at = now();
      v_count := v_count + 1;
    end loop;
  elsif p_content_type = 'company_profile' then
    update public.content_placements
    set is_active = false, updated_at = now()
    where company_profile_id = v_id_text::uuid;
    for v_item in select value from jsonb_array_elements(p_placements) loop
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'عنصر مكان الظهور غير صالح.' using errcode = '22023';
      end if;
      insert into public.content_placements(
        company_profile_id, placement_key, sort_order, is_active,
        starts_at, ends_at, is_highlighted, highlight_until
      ) values (
        v_id_text::uuid, v_item->>'placement_key',
        coalesce(nullif(v_item->>'sort_order','')::integer, 0),
        coalesce(nullif(v_item->>'is_active','')::boolean, true),
        nullif(v_item->>'starts_at','')::timestamptz,
        nullif(v_item->>'ends_at','')::timestamptz,
        coalesce(nullif(v_item->>'is_highlighted','')::boolean, false),
        nullif(v_item->>'highlight_until','')::timestamptz
      )
      on conflict (company_profile_id, placement_key) where company_profile_id is not null
      do update set
        sort_order = excluded.sort_order,
        is_active = excluded.is_active,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        is_highlighted = excluded.is_highlighted,
        highlight_until = excluded.highlight_until,
        updated_at = now();
      v_count := v_count + 1;
    end loop;
  elsif p_content_type = 'directory_entity' then
    update public.content_placements
    set is_active = false, updated_at = now()
    where directory_entity_id = v_id_text::uuid;
    for v_item in select value from jsonb_array_elements(p_placements) loop
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'عنصر مكان الظهور غير صالح.' using errcode = '22023';
      end if;
      insert into public.content_placements(
        directory_entity_id, placement_key, sort_order, is_active,
        starts_at, ends_at, is_highlighted, highlight_until
      ) values (
        v_id_text::uuid, v_item->>'placement_key',
        coalesce(nullif(v_item->>'sort_order','')::integer, 0),
        coalesce(nullif(v_item->>'is_active','')::boolean, true),
        nullif(v_item->>'starts_at','')::timestamptz,
        nullif(v_item->>'ends_at','')::timestamptz,
        coalesce(nullif(v_item->>'is_highlighted','')::boolean, false),
        nullif(v_item->>'highlight_until','')::timestamptz
      )
      on conflict (directory_entity_id, placement_key) where directory_entity_id is not null
      do update set
        sort_order = excluded.sort_order,
        is_active = excluded.is_active,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        is_highlighted = excluded.is_highlighted,
        highlight_until = excluded.highlight_until,
        updated_at = now();
      v_count := v_count + 1;
    end loop;
  elsif p_content_type = 'directory_project' then
    update public.content_placements
    set is_active = false, updated_at = now()
    where directory_project_id = v_id_text::uuid;
    for v_item in select value from jsonb_array_elements(p_placements) loop
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'عنصر مكان الظهور غير صالح.' using errcode = '22023';
      end if;
      insert into public.content_placements(
        directory_project_id, placement_key, sort_order, is_active,
        starts_at, ends_at, is_highlighted, highlight_until
      ) values (
        v_id_text::uuid, v_item->>'placement_key',
        coalesce(nullif(v_item->>'sort_order','')::integer, 0),
        coalesce(nullif(v_item->>'is_active','')::boolean, true),
        nullif(v_item->>'starts_at','')::timestamptz,
        nullif(v_item->>'ends_at','')::timestamptz,
        coalesce(nullif(v_item->>'is_highlighted','')::boolean, false),
        nullif(v_item->>'highlight_until','')::timestamptz
      )
      on conflict (directory_project_id, placement_key) where directory_project_id is not null
      do update set
        sort_order = excluded.sort_order,
        is_active = excluded.is_active,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        is_highlighted = excluded.is_highlighted,
        highlight_until = excluded.highlight_until,
        updated_at = now();
      v_count := v_count + 1;
    end loop;
  elsif p_content_type = 'directory_area' then
    update public.content_placements
    set is_active = false, updated_at = now()
    where directory_area_id = v_id_text::uuid;
    for v_item in select value from jsonb_array_elements(p_placements) loop
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'عنصر مكان الظهور غير صالح.' using errcode = '22023';
      end if;
      insert into public.content_placements(
        directory_area_id, placement_key, sort_order, is_active,
        starts_at, ends_at, is_highlighted, highlight_until
      ) values (
        v_id_text::uuid, v_item->>'placement_key',
        coalesce(nullif(v_item->>'sort_order','')::integer, 0),
        coalesce(nullif(v_item->>'is_active','')::boolean, true),
        nullif(v_item->>'starts_at','')::timestamptz,
        nullif(v_item->>'ends_at','')::timestamptz,
        coalesce(nullif(v_item->>'is_highlighted','')::boolean, false),
        nullif(v_item->>'highlight_until','')::timestamptz
      )
      on conflict (directory_area_id, placement_key) where directory_area_id is not null
      do update set
        sort_order = excluded.sort_order,
        is_active = excluded.is_active,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        is_highlighted = excluded.is_highlighted,
        highlight_until = excluded.highlight_until,
        updated_at = now();
      v_count := v_count + 1;
    end loop;
  elsif p_content_type = 'directory_opportunity' then
    update public.content_placements
    set is_active = false, updated_at = now()
    where directory_opportunity_id = v_id_text::uuid;
    for v_item in select value from jsonb_array_elements(p_placements) loop
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'عنصر مكان الظهور غير صالح.' using errcode = '22023';
      end if;
      insert into public.content_placements(
        directory_opportunity_id, placement_key, sort_order, is_active,
        starts_at, ends_at, is_highlighted, highlight_until
      ) values (
        v_id_text::uuid, v_item->>'placement_key',
        coalesce(nullif(v_item->>'sort_order','')::integer, 0),
        coalesce(nullif(v_item->>'is_active','')::boolean, true),
        nullif(v_item->>'starts_at','')::timestamptz,
        nullif(v_item->>'ends_at','')::timestamptz,
        coalesce(nullif(v_item->>'is_highlighted','')::boolean, false),
        nullif(v_item->>'highlight_until','')::timestamptz
      )
      on conflict (directory_opportunity_id, placement_key) where directory_opportunity_id is not null
      do update set
        sort_order = excluded.sort_order,
        is_active = excluded.is_active,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        is_highlighted = excluded.is_highlighted,
        highlight_until = excluded.highlight_until,
        updated_at = now();
      v_count := v_count + 1;
    end loop;
  else
    raise exception 'نوع المحتوى غير مدعوم.' using errcode = '22023';
  end if;

  return v_count;
end;
$$;

revoke all on function public.admin_save_content_placements(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.admin_save_content_placements(text, text, jsonb) to authenticated;

-- Auto-create default placements when an authorized admin first publishes an item.
-- INSERT ... ON CONFLICT DO NOTHING preserves manual hide/order decisions on later edits.
create or replace function public.content_placements_seed_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_order integer;
  v_feature_changed boolean := false;
begin
  if not private.layan_is_admin() then
    return new;
  end if;

  -- Only source tables that actually own these fields may read them.
  if tg_table_name = 'property_offers' then
    if tg_op = 'INSERT' then
      v_feature_changed := new.is_featured = true;
    else
      v_feature_changed :=
        old.status is distinct from new.status
        or old.is_featured is distinct from new.is_featured
        or old.featured_until is distinct from new.featured_until;
    end if;

    if new.status = 'available' then
      select coalesce(max(sort_order) + 1, 0) into v_order
      from public.content_placements where placement_key = 'home_properties';
      insert into public.content_placements(property_offer_id, placement_key, sort_order)
      values (new.id, 'home_properties', v_order)
      on conflict (property_offer_id, placement_key) where property_offer_id is not null do nothing;

      select coalesce(max(sort_order) + 1, 0) into v_order
      from public.content_placements where placement_key = 'offers';
      insert into public.content_placements(property_offer_id, placement_key, sort_order)
      values (new.id, 'offers', v_order)
      on conflict (property_offer_id, placement_key) where property_offer_id is not null do nothing;

      if v_feature_changed and new.is_featured = true
         and (new.featured_until is null or new.featured_until > now()) then
        select coalesce(max(sort_order) + 1, 0) into v_order
        from public.content_placements where placement_key = 'featured_properties';
        insert into public.content_placements(
          property_offer_id, placement_key, sort_order, ends_at,
          is_highlighted, highlight_until
        ) values (new.id, 'featured_properties', v_order, new.featured_until, true, new.featured_until)
        on conflict (property_offer_id, placement_key) where property_offer_id is not null
        do update set is_active = true, ends_at = excluded.ends_at,
          is_highlighted = true, highlight_until = excluded.highlight_until, updated_at = now();
      elsif v_feature_changed then
        update public.content_placements
        set is_active = false, updated_at = now()
        where property_offer_id = new.id and placement_key = 'featured_properties';
      end if;
    end if;

  elsif tg_table_name = 'marketplace_listings' then
    if tg_op = 'INSERT' then
      v_feature_changed := new.is_featured = true;
    else
      v_feature_changed :=
        old.status is distinct from new.status
        or old.is_featured is distinct from new.is_featured
        or old.featured_until is distinct from new.featured_until;
    end if;

    if new.status = 'approved' then
      select coalesce(max(sort_order) + 1, 0) into v_order
      from public.content_placements where placement_key = 'marketplace';
      insert into public.content_placements(marketplace_listing_id, placement_key, sort_order)
      values (new.id, 'marketplace', v_order)
      on conflict (marketplace_listing_id, placement_key) where marketplace_listing_id is not null do nothing;

      if v_feature_changed and new.is_featured = true
         and (new.featured_until is null or new.featured_until > now()) then
        select coalesce(max(sort_order) + 1, 0) into v_order
        from public.content_placements where placement_key = 'featured_services';
        insert into public.content_placements(
          marketplace_listing_id, placement_key, sort_order, ends_at,
          is_highlighted, highlight_until
        ) values (new.id, 'featured_services', v_order, new.featured_until, true, new.featured_until)
        on conflict (marketplace_listing_id, placement_key) where marketplace_listing_id is not null
        do update set is_active = true, ends_at = excluded.ends_at,
          is_highlighted = true, highlight_until = excluded.highlight_until, updated_at = now();
      elsif v_feature_changed then
        update public.content_placements
        set is_active = false, updated_at = now()
        where marketplace_listing_id = new.id and placement_key = 'featured_services';
      end if;
    end if;

  elsif tg_table_name = 'company_profiles' then
    if new.status = 'active' then
      select coalesce(max(sort_order) + 1, 0) into v_order
      from public.content_placements where placement_key = 'company_directory';
      insert into public.content_placements(company_profile_id, placement_key, sort_order)
      values (new.id, 'company_directory', v_order)
      on conflict (company_profile_id, placement_key) where company_profile_id is not null do nothing;
    end if;

  elsif tg_table_name = 'directory_entities' then
    if new.public_visible = true and new.verification_status = 'published' then
      if new.entity_type in ('marketing','brokerage','developer','sales_office')
         or new.service_category in ('real_estate_marketing','real_estate_brokerage','real_estate_sales','real_estate_development') then
        select coalesce(max(sort_order) + 1, 0) into v_order
        from public.content_placements where placement_key = 'company_directory';
        insert into public.content_placements(directory_entity_id, placement_key, sort_order)
        values (new.id, 'company_directory', v_order)
        on conflict (directory_entity_id, placement_key) where directory_entity_id is not null do nothing;
      end if;
      if new.service_category is not null or new.marketplace_category is not null
         or new.entity_type in ('contractor','consultant') then
        select coalesce(max(sort_order) + 1, 0) into v_order
        from public.content_placements where placement_key = 'marketplace_profiles';
        insert into public.content_placements(directory_entity_id, placement_key, sort_order)
        values (new.id, 'marketplace_profiles', v_order)
        on conflict (directory_entity_id, placement_key) where directory_entity_id is not null do nothing;
      end if;
      if new.entity_type in ('developer','public_authority')
         or new.service_category = 'real_estate_development' then
        select coalesce(max(sort_order) + 1, 0) into v_order
        from public.content_placements where placement_key = 'directory_entities';
        insert into public.content_placements(directory_entity_id, placement_key, sort_order)
        values (new.id, 'directory_entities', v_order)
        on conflict (directory_entity_id, placement_key) where directory_entity_id is not null do nothing;
      end if;
    end if;

  elsif tg_table_name = 'directory_projects' then
    if new.public_visible = true and new.verification_status = 'published' then
      select coalesce(max(sort_order) + 1, 0) into v_order
      from public.content_placements where placement_key = 'directory_projects';
      insert into public.content_placements(directory_project_id, placement_key, sort_order)
      values (new.id, 'directory_projects', v_order)
      on conflict (directory_project_id, placement_key) where directory_project_id is not null do nothing;
    end if;

  elsif tg_table_name = 'directory_areas' then
    if new.is_active = true and new.public_visible = true and new.verification_status = 'published' then
      select coalesce(max(sort_order) + 1, 0) into v_order
      from public.content_placements where placement_key = 'directory_areas';
      insert into public.content_placements(directory_area_id, placement_key, sort_order)
      values (new.id, 'directory_areas', v_order)
      on conflict (directory_area_id, placement_key) where directory_area_id is not null do nothing;
    end if;

  elsif tg_table_name = 'directory_opportunities' then
    if new.public_visible = true and new.verification_status = 'published' then
      select coalesce(max(sort_order) + 1, 0) into v_order
      from public.content_placements where placement_key = 'directory_opportunities';
      insert into public.content_placements(directory_opportunity_id, placement_key, sort_order)
      values (new.id, 'directory_opportunities', v_order)
      on conflict (directory_opportunity_id, placement_key) where directory_opportunity_id is not null do nothing;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.content_placements_seed_defaults() from public, anon, authenticated;
grant execute on function public.content_placements_seed_defaults() to authenticated;

drop trigger if exists content_placements_seed_property_defaults on public.property_offers;
create trigger content_placements_seed_property_defaults
  after insert or update of status, is_featured, featured_until on public.property_offers
  for each row execute function public.content_placements_seed_defaults();

drop trigger if exists content_placements_seed_marketplace_defaults on public.marketplace_listings;
create trigger content_placements_seed_marketplace_defaults
  after insert or update of status, is_featured, featured_until on public.marketplace_listings
  for each row execute function public.content_placements_seed_defaults();

drop trigger if exists content_placements_seed_company_defaults on public.company_profiles;
create trigger content_placements_seed_company_defaults
  after insert or update of status on public.company_profiles
  for each row execute function public.content_placements_seed_defaults();

drop trigger if exists content_placements_seed_entity_defaults on public.directory_entities;
create trigger content_placements_seed_entity_defaults
  after insert or update of public_visible, verification_status, entity_type, service_category, marketplace_category
  on public.directory_entities
  for each row execute function public.content_placements_seed_defaults();

drop trigger if exists content_placements_seed_project_defaults on public.directory_projects;
create trigger content_placements_seed_project_defaults
  after insert or update of public_visible, verification_status on public.directory_projects
  for each row execute function public.content_placements_seed_defaults();

drop trigger if exists content_placements_seed_area_defaults on public.directory_areas;
create trigger content_placements_seed_area_defaults
  after insert or update of is_active, public_visible, verification_status on public.directory_areas
  for each row execute function public.content_placements_seed_defaults();

drop trigger if exists content_placements_seed_opportunity_defaults on public.directory_opportunities;
create trigger content_placements_seed_opportunity_defaults
  after insert or update of public_visible, verification_status on public.directory_opportunities
  for each row execute function public.content_placements_seed_defaults();

-- Backfill the current public catalogue using each page's existing order as its starting point.
with ordered as (
  select id, row_number() over (order by is_featured desc, created_at desc, id desc) - 1 as position,
         is_featured, featured_until
  from public.property_offers
  where status = 'available'
)
insert into public.content_placements(
  property_offer_id, placement_key, sort_order, is_highlighted, highlight_until
)
select id, 'home_properties', position, is_featured,
       case when is_featured then featured_until else null end
from ordered
on conflict (property_offer_id, placement_key) where property_offer_id is not null do nothing;

with ordered as (
  select id, row_number() over (order by created_at desc, id desc) - 1 as position,
         is_featured, featured_until
  from public.property_offers
  where status = 'available'
)
insert into public.content_placements(
  property_offer_id, placement_key, sort_order, is_highlighted, highlight_until
)
select id, 'offers', position, is_featured,
       case when is_featured then featured_until else null end
from ordered
on conflict (property_offer_id, placement_key) where property_offer_id is not null do nothing;

with ordered as (
  select id, row_number() over (order by created_at desc, id desc) - 1 as position,
         featured_until
  from public.property_offers
  where status = 'available'
    and is_featured = true
    and (featured_until is null or featured_until > now())
)
insert into public.content_placements(
  property_offer_id, placement_key, sort_order, ends_at, is_highlighted, highlight_until
)
select id, 'featured_properties', position, featured_until, true, featured_until
from ordered
on conflict (property_offer_id, placement_key) where property_offer_id is not null do nothing;

with ordered as (
  select id, row_number() over (order by is_featured desc, created_at desc, id) - 1 as position,
         is_featured, featured_until
  from public.marketplace_listings
  where status = 'approved'
)
insert into public.content_placements(
  marketplace_listing_id, placement_key, sort_order, is_highlighted, highlight_until
)
select id, 'marketplace', position, is_featured,
       case when is_featured then featured_until else null end
from ordered
on conflict (marketplace_listing_id, placement_key) where marketplace_listing_id is not null do nothing;

with ordered as (
  select id, row_number() over (order by is_featured desc, created_at desc, id) - 1 as position,
         featured_until
  from public.marketplace_listings
  where status = 'approved'
    and is_featured = true
    and (featured_until is null or featured_until > now())
)
insert into public.content_placements(
  marketplace_listing_id, placement_key, sort_order, ends_at, is_highlighted, highlight_until
)
select id, 'featured_services', position, featured_until, true, featured_until
from ordered
on conflict (marketplace_listing_id, placement_key) where marketplace_listing_id is not null do nothing;

-- Merge both public company sources into one alphabetically ordered company-directory sequence.
with all_companies as (
  select 'company_profile'::text as content_type, id, company_name as display_name
  from public.company_profiles where status = 'active'
  union all
  select 'directory_entity'::text as content_type, id, name_ar as display_name
  from public.directory_entities
  where public_visible = true and verification_status = 'published'
    and (entity_type in ('marketing','brokerage','developer','sales_office')
        or service_category in ('real_estate_marketing','real_estate_brokerage','real_estate_sales','real_estate_development'))
), ordered as (
  select content_type, id,
         row_number() over (order by display_name collate "C", content_type, id) - 1 as position
  from all_companies
)
insert into public.content_placements(
  company_profile_id, directory_entity_id, placement_key, sort_order
)
select
  case when content_type = 'company_profile' then id end,
  case when content_type = 'directory_entity' then id end,
  'company_directory',
  position
from ordered
on conflict do nothing;

with ordered as (
  select id, row_number() over (order by name_ar collate "C", id) - 1 as position
  from public.directory_entities
  where public_visible = true and verification_status = 'published'
    and (service_category is not null or marketplace_category is not null
         or entity_type in ('contractor','consultant'))
)
insert into public.content_placements(directory_entity_id, placement_key, sort_order)
select id, 'marketplace_profiles', position from ordered
on conflict (directory_entity_id, placement_key) where directory_entity_id is not null do nothing;

with ordered as (
  select id, row_number() over (order by name_ar collate "C", id) - 1 as position
  from public.directory_entities
  where public_visible = true and verification_status = 'published'
    and (entity_type in ('developer','public_authority') or service_category = 'real_estate_development')
)
insert into public.content_placements(directory_entity_id, placement_key, sort_order)
select id, 'directory_entities', position from ordered
on conflict (directory_entity_id, placement_key) where directory_entity_id is not null do nothing;

with ordered as (
  select id, row_number() over (order by name_ar collate "C", id) - 1 as position
  from public.directory_projects
  where public_visible = true and verification_status = 'published'
)
insert into public.content_placements(directory_project_id, placement_key, sort_order)
select id, 'directory_projects', position from ordered
on conflict (directory_project_id, placement_key) where directory_project_id is not null do nothing;

with ordered as (
  select id, row_number() over (order by name_ar collate "C", id) - 1 as position
  from public.directory_areas
  where is_active = true and public_visible = true and verification_status = 'published'
)
insert into public.content_placements(directory_area_id, placement_key, sort_order)
select id, 'directory_areas', position from ordered
on conflict (directory_area_id, placement_key) where directory_area_id is not null do nothing;

with ordered as (
  select id, row_number() over (order by announcement_date desc nulls last, id) - 1 as position
  from public.directory_opportunities
  where public_visible = true and verification_status = 'published'
)
insert into public.content_placements(directory_opportunity_id, placement_key, sort_order)
select id, 'directory_opportunities', position from ordered
on conflict (directory_opportunity_id, placement_key) where directory_opportunity_id is not null do nothing;

comment on table public.content_placements is
  'Admin-managed publication slots for properties, marketplace listings, company profiles and directory content. Supplier ads and platform sponsors retain their existing compatible placement columns.';

comment on column public.content_placements.sort_order is
  'Independent order within placement_key; one content item may have a different order in each placement.';
