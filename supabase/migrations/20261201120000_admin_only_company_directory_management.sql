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

-- Admin editor reads only the profile id from the base table for a scoped PATCH.
-- Public profile fields remain available through company_profiles_public.
grant select (id) on public.company_profiles to authenticated;
grant update (
  company_name, category, description, services, city, logo_url, address,
  phone, whatsapp, website, gallery_urls, projects
) on public.company_profiles to authenticated;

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
