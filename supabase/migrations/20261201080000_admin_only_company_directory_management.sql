-- Make company, service-provider, and directory profile management admin-only.
-- Preserve existing public reads and all existing records. Apply only after preview validation.
BEGIN;

-- Keep the published company directory readable, but stop public self-registration and owner edits.
DROP POLICY IF EXISTS company_profiles_owner_submit ON public.company_profiles;
DROP POLICY IF EXISTS company_profiles_update_scope ON public.company_profiles;
DROP POLICY IF EXISTS company_profiles_admin_insert ON public.company_profiles;
DROP POLICY IF EXISTS company_profiles_admin_update ON public.company_profiles;
DROP POLICY IF EXISTS company_profiles_admin_delete ON public.company_profiles;

CREATE POLICY company_profiles_admin_insert
ON public.company_profiles
FOR INSERT TO authenticated
WITH CHECK (private.layan_is_owner());

CREATE POLICY company_profiles_admin_update
ON public.company_profiles
FOR UPDATE TO authenticated
USING (private.layan_is_owner())
WITH CHECK (private.layan_is_owner());

CREATE POLICY company_profiles_admin_delete
ON public.company_profiles
FOR DELETE TO authenticated
USING (private.layan_is_owner());

-- Stop new ownership claims. Existing claim records remain available to the administration.
DROP POLICY IF EXISTS company_claim_requests_insert_own_pending ON public.company_claim_requests;
REVOKE INSERT ON public.company_claim_requests FROM anon, authenticated;

-- Remove representative/team self-management on directory-backed company and service profiles.
DROP POLICY IF EXISTS company_entity_managers_read_own_or_admin ON public.company_entity_managers;
CREATE POLICY company_entity_managers_admin_read
ON public.company_entity_managers
FOR SELECT TO authenticated
USING (private.layan_is_admin());

DROP POLICY IF EXISTS company_entity_manager_members_read_related ON public.company_entity_manager_members;
CREATE POLICY company_entity_manager_members_admin_read
ON public.company_entity_manager_members
FOR SELECT TO authenticated
USING (private.layan_is_admin());

-- Remove delegated team visibility from company-profile submissions as well.
DROP POLICY IF EXISTS company_profile_manager_members_read_related ON public.company_profile_manager_members;
CREATE POLICY company_profile_manager_members_admin_read
ON public.company_profile_manager_members
FOR SELECT TO authenticated
USING (private.layan_is_admin());

-- Media can be uploaded and reviewed only by the administration.
DROP POLICY IF EXISTS directory_media_owner_read ON public.directory_media_assets;
DROP POLICY IF EXISTS directory_media_verified_manager_insert ON public.directory_media_assets;
DROP POLICY IF EXISTS directory_media_owner_pending_update ON public.directory_media_assets;
DROP POLICY IF EXISTS directory_media_owner_pending_delete ON public.directory_media_assets;
DROP POLICY IF EXISTS directory_media_admin_insert ON public.directory_media_assets;

CREATE POLICY directory_media_admin_insert
ON public.directory_media_assets
FOR INSERT TO authenticated
WITH CHECK (
  private.layan_is_admin()
  AND owner_user_id = (SELECT auth.uid())
  AND status = 'pending'
  AND reviewed_by IS NULL
  AND reviewed_at IS NULL
  AND EXISTS (
    SELECT 1 FROM public.directory_entities e
    WHERE e.id = directory_media_assets.directory_entity_id
      AND e.public_visible = true
      AND e.verification_status = 'published'
  )
  AND (
    project_id IS NULL
    OR (
      media_kind = 'project_gallery'
      AND EXISTS (
        SELECT 1
        FROM public.directory_project_entities r
        JOIN public.directory_projects p ON p.id = r.project_id
        WHERE r.project_id = directory_media_assets.project_id
          AND r.entity_id = directory_media_assets.directory_entity_id
          AND r.relation_type IN ('developer','land_owner')
          AND p.public_visible = true
          AND p.verification_status = 'published'
      )
    )
  )
);

DROP POLICY IF EXISTS directory_media_storage_verified_upload ON storage.objects;
DROP POLICY IF EXISTS directory_media_storage_owner_read ON storage.objects;
DROP POLICY IF EXISTS directory_media_storage_owner_pending_delete ON storage.objects;
DROP POLICY IF EXISTS directory_media_storage_admin_upload ON storage.objects;

CREATE POLICY directory_media_storage_admin_upload
ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'asyut-directory-media'
  AND private.layan_is_admin()
  AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND (storage.foldername(name))[2] = (SELECT auth.uid())::text
  AND name ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|avif)$'
);

-- Remove direct self-service RPC entry points. Admin review/list RPCs remain available.
REVOKE ALL ON FUNCTION private.company_entity_manager_access(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_entity_manager_invite(uuid,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_entity_manager_member_list(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_entity_manager_revoke(uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_entity_profile_update_direct(uuid,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_entity_profile_update_submit(uuid,jsonb) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.company_entity_manager_invite(uuid,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_entity_manager_member_list(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_entity_manager_revoke(uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_entity_profile_update_direct(uuid,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_entity_profile_update_submit(uuid,jsonb) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION private.company_profile_manager_access(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_profile_manager_invite(uuid,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_profile_manager_member_list(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_profile_manager_revoke(uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_profile_update_direct(uuid,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_profile_sensitive_update_submit(uuid,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.layan_company_profile_set_representative_details(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.layan_company_owner_profile() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.layan_submit_company_profile(jsonb) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.company_profile_manager_invite(uuid,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_profile_manager_member_list(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_profile_manager_revoke(uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_profile_update_direct(uuid,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_profile_sensitive_update_submit(uuid,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.layan_company_profile_set_representative_details(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.layan_company_owner_profile() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.layan_submit_company_profile(jsonb) FROM PUBLIC, anon, authenticated;

-- Disable member-submitted project and unit requests. The administration manages the records directly.
REVOKE ALL ON FUNCTION private.company_project_request_submit(uuid,text,uuid,jsonb,text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_project_request_submit(uuid,text,uuid,jsonb,text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_project_unit_request_submit(uuid,uuid,jsonb,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_project_unit_request_submit(uuid,uuid,jsonb,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_project_requests_mine() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_project_requests_mine() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.company_project_unit_requests_mine() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_project_unit_requests_mine() FROM PUBLIC, anon, authenticated;

COMMIT;
