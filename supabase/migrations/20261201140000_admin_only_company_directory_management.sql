-- Admin-only ownership and publishing for company, service-provider and directory profiles.
-- Deliberately preserves public SELECT policies and customer property-ad submission paths.
-- Apply only after preview review and explicit production approval.

begin;

-- Company profile self-service: submissions and edits are now handled by administration.
drop policy if exists company_profiles_owner_submit on public.company_profiles;
drop policy if exists company_profiles_update_scope on public.company_profiles;
create policy company_profiles_update_scope
  on public.company_profiles for update to authenticated
  using (private.layan_is_owner())
  with check (private.layan_is_owner());

-- A representative may no longer claim a directory profile or submit profile edits.
drop policy if exists company_claim_requests_insert_own_pending on public.company_claim_requests;
drop policy if exists directory_media_owner_pending_delete on public.directory_media_assets;
drop policy if exists directory_media_owner_pending_update on public.directory_media_assets;
drop policy if exists directory_media_owner_read on public.directory_media_assets;
drop policy if exists directory_media_verified_manager_insert on public.directory_media_assets;

-- Remove company-representative upload/read/delete access to the private media bucket.
drop policy if exists directory_media_storage_owner_pending_delete on storage.objects;
drop policy if exists directory_media_storage_owner_read on storage.objects;
drop policy if exists directory_media_storage_verified_upload on storage.objects;

-- Company project/unit creation and linking are admin-only. Keep public read policies.
drop policy if exists marketplace_listing_provider_links_verified_manager_insert on public.marketplace_listing_provider_links;

-- Keep the admin review/list RPCs. Remove authenticated access to representative self-service RPCs.
revoke execute on function public.company_entity_manager_invite(uuid,text,text) from authenticated;
revoke execute on function public.company_entity_manager_member_list(uuid) from authenticated;
revoke execute on function public.company_entity_manager_revoke(uuid,uuid) from authenticated;
revoke execute on function public.company_entity_profile_update_direct(uuid,jsonb) from authenticated;
revoke execute on function public.company_entity_profile_update_submit(uuid,jsonb) from authenticated;
revoke execute on function public.company_profile_manager_invite(uuid,text,text) from authenticated;
revoke execute on function public.company_profile_manager_member_list(uuid) from authenticated;
revoke execute on function public.company_profile_manager_revoke(uuid,uuid) from authenticated;
revoke execute on function public.company_profile_sensitive_update_submit(uuid,jsonb) from authenticated;
revoke execute on function public.company_profile_update_direct(uuid,jsonb) from authenticated;
revoke execute on function public.company_project_request_submit(uuid,text,uuid,jsonb,text,text,text) from authenticated;
revoke execute on function public.company_project_requests_mine() from authenticated;
revoke execute on function public.company_project_unit_request_submit(uuid,uuid,jsonb,text,text) from authenticated;
revoke execute on function public.company_project_unit_requests_mine() from authenticated;
revoke execute on function public.layan_company_owner_profile() from authenticated;
revoke execute on function public.layan_submit_company_profile(jsonb) from authenticated;
revoke execute on function public.layan_company_profile_set_representative_details(uuid,text,text,text,text) from authenticated;

commit;
