-- Admin-only management for company, service-provider and directory profiles.
-- Public reads and ordinary customer property-ad flows remain unchanged.
-- Apply only after explicit production approval.

begin;

-- The legacy company_profiles INSERT/UPDATE policies allowed self-service submission/editing.
drop policy if exists company_profiles_owner_submit on public.company_profiles;
drop policy if exists company_profiles_update_scope on public.company_profiles;
create policy company_profiles_update_scope
  on public.company_profiles for update to authenticated
  using (private.layan_is_admin())
  with check (private.layan_is_admin());

-- A company may no longer claim a directory profile.
drop policy if exists company_claim_requests_insert_own_pending on public.company_claim_requests;

-- Remove representative media metadata access while preserving public approved reads
-- and the existing administrator SELECT/UPDATE/DELETE policies.
drop policy if exists directory_media_owner_pending_delete on public.directory_media_assets;
drop policy if exists directory_media_owner_pending_update on public.directory_media_assets;
drop policy if exists directory_media_owner_read on public.directory_media_assets;
drop policy if exists directory_media_verified_manager_insert on public.directory_media_assets;

drop policy if exists directory_media_admin_insert on public.directory_media_assets;
create policy directory_media_admin_insert
  on public.directory_media_assets for insert to authenticated
  with check (
    private.layan_is_admin()
    and owner_user_id = (select auth.uid())
    and status = 'approved'
    and reviewed_by = (select auth.uid())
    and reviewed_at is not null
  );

-- Remove representative access to the existing private directory media bucket.
drop policy if exists directory_media_storage_owner_pending_delete on storage.objects;
drop policy if exists directory_media_storage_owner_read on storage.objects;
drop policy if exists directory_media_storage_verified_upload on storage.objects;

drop policy if exists directory_media_storage_admin_insert on storage.objects;
create policy directory_media_storage_admin_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'asyut-directory-media'
    and private.layan_is_admin()
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and name ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|jpeg|png|webp|avif)$'
  );

-- Company representatives may no longer create provider links on marketplace listings.
drop policy if exists marketplace_listing_provider_links_verified_manager_insert
  on public.marketplace_listing_provider_links;

-- Remove the self-service company profile, manager, project and unit RPC entry points.
-- Exact signatures were verified against the live production catalog (read-only).
revoke execute on function public.company_entity_manager_invite(uuid,text,text) from public, anon, authenticated;
revoke execute on function public.company_entity_manager_member_list(uuid) from public, anon, authenticated;
revoke execute on function public.company_entity_manager_revoke(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.company_entity_profile_update_direct(uuid,jsonb) from public, anon, authenticated;
revoke execute on function public.company_entity_profile_update_submit(uuid,jsonb) from public, anon, authenticated;
revoke execute on function public.company_profile_manager_invite(uuid,text,text) from public, anon, authenticated;
revoke execute on function public.company_profile_manager_member_list(uuid) from public, anon, authenticated;
revoke execute on function public.company_profile_manager_revoke(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.company_profile_sensitive_update_submit(uuid,jsonb) from public, anon, authenticated;
revoke execute on function public.company_profile_update_direct(uuid,jsonb) from public, anon, authenticated;
revoke execute on function public.company_project_request_submit(uuid,text,uuid,jsonb,text,text,text) from public, anon, authenticated;
revoke execute on function public.company_project_requests_mine() from public, anon, authenticated;
revoke execute on function public.company_project_unit_request_submit(uuid,uuid,jsonb,text,text) from public, anon, authenticated;
revoke execute on function public.company_project_unit_requests_mine() from public, anon, authenticated;
revoke execute on function public.layan_company_owner_profile() from public, anon, authenticated;
revoke execute on function public.layan_submit_company_profile(jsonb) from public, anon, authenticated;
revoke execute on function public.layan_company_profile_set_representative_details(uuid,text,text,text,text) from public, anon, authenticated;

commit;
