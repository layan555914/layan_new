-- Company, service-provider and directory profiles are managed by ASYUT AQAR admins only.
-- Preserve public reads and all existing records; close owner/manager self-service write paths.

begin;

-- Legacy company_profiles remain publicly readable through the scoped public view,
-- but only the platform owner may insert or update the underlying records.
drop policy if exists company_profiles_owner_submit on public.company_profiles;
drop policy if exists company_profiles_update_scope on public.company_profiles;
create policy company_profiles_admin_insert
  on public.company_profiles
  for insert to authenticated
  with check (private.layan_is_owner());
create policy company_profiles_admin_update
  on public.company_profiles
  for update to authenticated
  using (private.layan_is_owner())
  with check (private.layan_is_owner());

-- Company profile changes use a narrowly scoped administrator RPC, not direct table writes.
create or replace function private.layan_admin_update_company_profile(p_id uuid, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
begin
  if not private.layan_is_admin() then
    raise exception 'هذه العملية متاحة لإدارة أسيوط عقار فقط.' using errcode = '42501';
  end if;
  if p_id is null or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'بيانات تحديث ملف الشركة غير صحيحة.' using errcode = '22023';
  end if;
  if p_payload ? 'website' and nullif(btrim(p_payload->>'website'), '') is not null
     and not public.layan_is_http_url(p_payload->>'website') then
    raise exception 'رابط الموقع الإلكتروني غير صالح.' using errcode = '22023';
  end if;
  if p_payload ? 'logo_url' and nullif(btrim(p_payload->>'logo_url'), '') is not null
     and not public.layan_is_http_url(p_payload->>'logo_url') then
    raise exception 'رابط الشعار غير صالح.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload->'gallery_urls') = 'array' and exists (
    select 1 from jsonb_array_elements_text(p_payload->'gallery_urls') as item(url)
    where not public.layan_is_http_url(item.url)
  ) then
    raise exception 'أحد روابط صور الأعمال غير صالح.' using errcode = '22023';
  end if;

  update public.company_profiles as cp
  set company_name = coalesce(nullif(btrim(p_payload->>'company_name'), ''), cp.company_name),
      category = coalesce(nullif(btrim(p_payload->>'category'), ''), cp.category),
      description = coalesce(nullif(btrim(p_payload->>'description'), ''), cp.description),
      services = case when jsonb_typeof(p_payload->'services') = 'array'
        then array(select jsonb_array_elements_text(p_payload->'services')) else cp.services end,
      city = coalesce(nullif(btrim(p_payload->>'city'), ''), cp.city),
      address = case when p_payload ? 'address' then nullif(btrim(p_payload->>'address'), '') else cp.address end,
      phone = coalesce(nullif(btrim(p_payload->>'phone'), ''), cp.phone),
      whatsapp = case when p_payload ? 'whatsapp' then nullif(btrim(p_payload->>'whatsapp'), '') else cp.whatsapp end,
      website = case when p_payload ? 'website' then nullif(btrim(p_payload->>'website'), '') else cp.website end,
      logo_url = case when p_payload ? 'logo_url' then nullif(btrim(p_payload->>'logo_url'), '') else cp.logo_url end,
      gallery_urls = case when jsonb_typeof(p_payload->'gallery_urls') = 'array'
        then array(select jsonb_array_elements_text(p_payload->'gallery_urls')) else cp.gallery_urls end,
      projects = case when jsonb_typeof(p_payload->'projects') = 'array'
        then p_payload->'projects' else cp.projects end,
      updated_at = now()
  where cp.id = p_id and cp.status = 'active'
  returning cp.id into v_id;

  if v_id is null then
    raise exception 'ملف الشركة غير موجود أو غير منشور.' using errcode = 'P0002';
  end if;
  return v_id;
end;
$function$;

revoke all on function private.layan_admin_update_company_profile(uuid, jsonb) from public, anon, authenticated;

create or replace function public.layan_admin_update_company_profile(p_id uuid, p_payload jsonb)
returns uuid
language sql
security definer
set search_path = ''
as $function$
  select private.layan_admin_update_company_profile(p_id, p_payload);
$function$;

revoke all on function public.layan_admin_update_company_profile(uuid, jsonb) from public, anon;
grant execute on function public.layan_admin_update_company_profile(uuid, jsonb) to authenticated;

-- Stop new public claim requests; historical requests remain intact for admin reference.
revoke all on function public.company_claim_admin_review(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function private.company_claim_admin_review(uuid, text, text, text, text) from public, anon, authenticated;
drop policy if exists company_claim_requests_insert_own_pending on public.company_claim_requests;
revoke insert on public.company_claim_requests from authenticated;

-- Company representatives and their team members can no longer edit company/service files,
-- submit profile changes, invite managers, or submit new projects/units.
revoke all on function public.layan_submit_company_profile(jsonb) from public, anon, authenticated;
revoke all on function private.layan_submit_company_profile(jsonb) from public, anon, authenticated;
revoke all on function public.layan_company_profile_set_representative_details(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function private.layan_company_profile_set_representative_details(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.company_profile_update_direct(uuid, jsonb) from public, anon, authenticated;
revoke all on function private.company_profile_update_direct(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.company_profile_sensitive_update_submit(uuid, jsonb) from public, anon, authenticated;
revoke all on function private.company_profile_sensitive_update_submit(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.company_profile_manager_invite(uuid, text, text) from public, anon, authenticated;
revoke all on function private.company_profile_manager_invite(uuid, text, text) from public, anon, authenticated;
revoke all on function public.company_profile_manager_revoke(uuid, uuid) from public, anon, authenticated;
revoke all on function private.company_profile_manager_revoke(uuid, uuid) from public, anon, authenticated;
revoke all on function public.company_profile_manager_member_list(uuid) from public, anon, authenticated;
revoke all on function private.company_profile_manager_member_list(uuid) from public, anon, authenticated;

revoke all on function public.company_entity_manager_invite(uuid, text, text) from public, anon, authenticated;
revoke all on function private.company_entity_manager_invite(uuid, text, text) from public, anon, authenticated;
revoke all on function public.company_entity_manager_revoke(uuid, uuid) from public, anon, authenticated;
revoke all on function private.company_entity_manager_revoke(uuid, uuid) from public, anon, authenticated;
revoke all on function public.company_entity_manager_member_list(uuid) from public, anon, authenticated;
revoke all on function private.company_entity_manager_member_list(uuid) from public, anon, authenticated;
revoke all on function public.company_entity_profile_update_direct(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.company_entity_profile_update_submit(uuid, jsonb) from public, anon, authenticated;
revoke all on function private.company_entity_profile_update_submit(uuid, jsonb) from public, anon, authenticated;
revoke all on function private.company_entity_profile_update_direct(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.company_project_request_submit(uuid, text, uuid, jsonb, text, text, text) from public, anon, authenticated;
revoke all on function private.company_project_request_submit(uuid, text, uuid, jsonb, text, text, text) from public, anon, authenticated;
revoke all on function public.company_project_unit_request_submit(uuid, uuid, jsonb, text, text) from public, anon, authenticated;
revoke all on function private.company_project_unit_request_submit(uuid, uuid, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.company_project_requests_mine() from public, anon, authenticated;
revoke all on function private.company_project_requests_mine() from public, anon, authenticated;
revoke all on function public.company_project_unit_requests_mine() from public, anon, authenticated;
revoke all on function private.company_project_unit_requests_mine() from public, anon, authenticated;

-- Remove every owner/manager path for directory image upload, replacement, and deletion.
drop policy if exists directory_media_owner_pending_delete on public.directory_media_assets;
drop policy if exists directory_media_owner_pending_update on public.directory_media_assets;
drop policy if exists directory_media_owner_read on public.directory_media_assets;
drop policy if exists directory_media_verified_manager_insert on public.directory_media_assets;

drop policy if exists directory_media_storage_owner_pending_delete on storage.objects;
drop policy if exists directory_media_storage_owner_read on storage.objects;
drop policy if exists directory_media_storage_verified_upload on storage.objects;

-- Permit the dedicated admin storage path while retaining the legacy owner-path constraint for historical rows.
alter table public.directory_media_assets
  drop constraint if exists directory_media_storage_path_contract;
alter table public.directory_media_assets
  add constraint directory_media_storage_path_contract check (
    storage_path ~ (
      '^' || directory_entity_id::text || '/' || owner_user_id::text ||
      '/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp|avif)$'
    )
    or storage_path ~ (
      '^admin/' || directory_entity_id::text ||
      '/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp|avif)$'
    )
  );

-- Admins may upload images directly as approved content; public users retain approved-image reads only.
grant insert on public.directory_media_assets to authenticated;
grant update (status, review_note, reviewed_by, reviewed_at, updated_at) on public.directory_media_assets to authenticated;
drop policy if exists directory_media_admin_insert on public.directory_media_assets;
create policy directory_media_admin_insert
  on public.directory_media_assets
  for insert to authenticated
  with check (
    private.layan_is_admin()
    and owner_user_id = (select auth.uid())
    and status = 'approved'
    and reviewed_by = (select auth.uid())
    and reviewed_at is not null
  );

drop policy if exists directory_media_storage_admin_upload on storage.objects;
create policy directory_media_storage_admin_upload
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'asyut-directory-media'
    and private.layan_is_admin()
    and name ~* '^admin/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|avif)$'
  );

commit;

    )
    or storage_path ~ (
      '^admin/' || directory_entity_id::text ||
      '/[0-9a-fA-F-]{36}\\.(jpg|jpeg|png|webp|avif)grant insert on public.directory_media_assets to authenticated;
grant update (status, review_note, reviewed_by, reviewed_at, updated_at) on public.directory_media_assets to authenticated;
drop policy if exists directory_media_admin_insert on public.directory_media_assets;
create policy directory_media_admin_insert
  on public.directory_media_assets
  for insert to authenticated
  with check (
    private.layan_is_admin()
    and owner_user_id = (select auth.uid())
    and status = 'approved'
    and reviewed_by = (select auth.uid())
    and reviewed_at is not null
  );

drop policy if exists directory_media_storage_admin_upload on storage.objects;
create policy directory_media_storage_admin_upload
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'asyut-directory-media'
    and private.layan_is_admin()
    and name ~* '^admin/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|avif)$'
  );

commit;

    )
  );

-- Admins may upload images directly as approved content; public users retain approved-image reads only.
grant insert on public.directory_media_assets to authenticated;
grant update (status, review_note, reviewed_by, reviewed_at, updated_at) on public.directory_media_assets to authenticated;
drop policy if exists directory_media_admin_insert on public.directory_media_assets;
create policy directory_media_admin_insert
  on public.directory_media_assets
  for insert to authenticated
  with check (
    private.layan_is_admin()
    and owner_user_id = (select auth.uid())
    and status = 'approved'
    and reviewed_by = (select auth.uid())
    and reviewed_at is not null
  );

drop policy if exists directory_media_storage_admin_upload on storage.objects;
create policy directory_media_storage_admin_upload
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'asyut-directory-media'
    and private.layan_is_admin()
    and name ~* '^admin/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|avif)$'
  );

commit;
