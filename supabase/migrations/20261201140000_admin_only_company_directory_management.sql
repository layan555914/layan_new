-- Admin-only management for company, service-provider and directory profiles.
-- Public reads and ordinary customer property-ad flows remain unchanged.
-- Apply only after explicit production approval.

-- The legacy company_profiles INSERT/UPDATE policies allowed self-service submission/editing.
drop policy if exists company_profiles_owner_submit on public.company_profiles;
drop policy if exists company_profiles_update_scope on public.company_profiles;
create policy company_profiles_update_scope
  on public.company_profiles for update to authenticated
  using (private.layan_is_admin())
  with check (private.layan_is_admin());

-- A company may no longer claim a directory profile.
drop policy if exists company_claim_requests_insert_own_pending on public.company_claim_requests;

-- Authenticated already has SELECT for admin-returned representations and public approved reads.
-- Grant INSERT only; RLS below limits metadata creation to approved platform admins.
GRANT INSERT ON TABLE public.directory_media_assets TO authenticated;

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

-- Marketplace provider links are managed by platform administrators only.
-- Keep public/owner SELECT visibility, but remove all owner/member write policies.
drop policy if exists marketplace_listing_provider_links_verified_manager_insert
  on public.marketplace_listing_provider_links;
drop policy if exists marketplace_listing_provider_links_owner_delete
  on public.marketplace_listing_provider_links;
drop policy if exists marketplace_listing_provider_links_admin_insert
  on public.marketplace_listing_provider_links;
drop policy if exists marketplace_listing_provider_links_admin_update
  on public.marketplace_listing_provider_links;
drop policy if exists marketplace_listing_provider_links_admin_delete
  on public.marketplace_listing_provider_links;

create policy marketplace_listing_provider_links_admin_insert
  on public.marketplace_listing_provider_links
  for insert to authenticated
  with check (
    private.layan_is_admin()
    and linked_by = (select auth.uid())
  );

create policy marketplace_listing_provider_links_admin_delete
  on public.marketplace_listing_provider_links
  for delete to authenticated
  using (private.layan_is_admin());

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


-- Align directory write access with the same administrator predicate used by the UI.
-- Existing owner policies remain in place; these policies add the other approved admins.
DO $admin_policies$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'directory_entities','directory_projects','directory_project_entities',
    'directory_areas','directory_opportunities','directory_sources',
    'directory_entity_sources','directory_project_sources','directory_opportunity_sources'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_all_admins', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (private.layan_is_admin()) WITH CHECK (private.layan_is_admin())',
      t || '_admin_all_admins', t
    );
  END LOOP;
END
$admin_policies$;

DROP POLICY IF EXISTS directory_change_log_admin_insert ON public.directory_change_log;
CREATE POLICY directory_change_log_admin_insert
  ON public.directory_change_log FOR INSERT TO authenticated
  WITH CHECK (private.layan_is_admin());

-- Audited directory edits must accept approved administrators, not only the platform owner.
CREATE OR REPLACE FUNCTION public.directory_admin_mutate_with_audit(p_table_name text, p_operation text, p_record_id uuid, p_data jsonb, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_allowed_columns text[];
  v_key text;
  v_assignments text;
  v_columns text;
  v_values text;
  v_before jsonb;
  v_after jsonb;
  v_old_values jsonb := '{}'::jsonb;
  v_new_values jsonb;
  v_audit_record_id uuid;
  v_audit_id uuid;
  v_expected_owner_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'مسؤول قاعدة البيانات فقط يمكنه تنفيذ هذه العملية.'
      USING ERRCODE = '42501';
  END IF;

  IF p_data IS NULL
     OR jsonb_typeof(p_data) <> 'object'
     OR p_data = '{}'::jsonb THEN
    RAISE EXCEPTION 'بيانات العملية يجب أن تكون كائن JSON غير فارغ.'
      USING ERRCODE = '22023';
  END IF;

  IF p_operation = 'update' THEN
    IF p_record_id IS NULL THEN
      RAISE EXCEPTION 'معرّف السجل مطلوب للتعديل.'
        USING ERRCODE = '22023';
    END IF;

    CASE p_table_name
      WHEN 'directory_entities' THEN
        v_allowed_columns := ARRAY[
          'name_ar','name_en','description','website_url','public_phone',
          'public_email','public_address','primary_area_id','public_visible',
          'verification_status','last_verified_at','next_review_at','marketplace_category'
        ];
      WHEN 'directory_projects' THEN
        v_allowed_columns := ARRAY[
          'name_ar','name_en','description','location_text','area_id',
          'project_status','public_visible','verification_status',
          'last_verified_at','next_review_at'
        ];
      WHEN 'directory_areas' THEN
        v_allowed_columns := ARRAY[
          'name_ar','name_en','slug','area_type','description','notes',
          'is_active','public_visible','verification_status',
          'last_verified_at','next_review_at'
        ];
      WHEN 'directory_opportunities' THEN
        v_allowed_columns := ARRAY[
          'name_ar','city','activity','announcement_date','opportunity_type',
          'source_claimed_status','size_description','terms_as_published',
          'notes','public_visible','verification_status'
        ];
      WHEN 'directory_sources' THEN
        v_allowed_columns := ARRAY[
          'title','publisher','source_type','source_url','publication_date',
          'confidence_level','notes','is_public'
        ];
      ELSE
        RAISE EXCEPTION 'هذا الجدول غير مسموح بالتعديل من هذه الواجهة.'
          USING ERRCODE = '22023';
    END CASE;

  ELSIF p_operation = 'insert' THEN
    CASE p_table_name
      WHEN 'directory_sources' THEN
        IF p_record_id IS NOT NULL THEN
          RAISE EXCEPTION 'لا ترسل معرّف سجل عند إضافة مصدر جديد.'
            USING ERRCODE = '22023';
        END IF;
        v_allowed_columns := ARRAY[
          'title','publisher','source_type','source_url','publication_date',
          'confidence_level','is_public','notes'
        ];
      WHEN 'directory_entity_sources' THEN
        v_allowed_columns := ARRAY['entity_id','source_id','claim_key'];
        v_expected_owner_id := NULLIF(p_data ->> 'entity_id', '')::uuid;
      WHEN 'directory_project_sources' THEN
        v_allowed_columns := ARRAY['project_id','source_id','claim_key'];
        v_expected_owner_id := NULLIF(p_data ->> 'project_id', '')::uuid;
      WHEN 'directory_opportunity_sources' THEN
        v_allowed_columns := ARRAY['opportunity_id','source_id','claim_key'];
        v_expected_owner_id := NULLIF(p_data ->> 'opportunity_id', '')::uuid;
      ELSE
        RAISE EXCEPTION 'هذا الجدول غير مسموح بالإضافة من هذه الواجهة.'
          USING ERRCODE = '22023';
    END CASE;

    IF p_table_name <> 'directory_sources'
       AND (p_record_id IS NULL OR v_expected_owner_id IS DISTINCT FROM p_record_id) THEN
      RAISE EXCEPTION 'معرّف السجل المرتبط بالمصدر غير مطابق.'
        USING ERRCODE = '22023';
    END IF;

  ELSE
    RAISE EXCEPTION 'نوع العملية غير مدعوم.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_object_keys(p_data) AS supplied(key_name)
    WHERE NOT (supplied.key_name = ANY(v_allowed_columns))
  ) THEN
    RAISE EXCEPTION 'تحتوي البيانات على حقل غير مسموح لهذه العملية.'
      USING ERRCODE = '22023';
  END IF;

  IF p_operation = 'update' THEN
    EXECUTE format(
      'SELECT to_jsonb(target) FROM public.%I AS target WHERE target.id = $1 FOR UPDATE',
      p_table_name
    )
    INTO v_before
    USING p_record_id;

    IF v_before IS NULL THEN
      RAISE EXCEPTION 'السجل المطلوب غير موجود.'
        USING ERRCODE = 'P0002';
    END IF;

    SELECT string_agg(
      format(
        '%I = (jsonb_populate_record(NULL::public.%I, $2)).%I',
        supplied.key_name,
        p_table_name,
        supplied.key_name
      ),
      ', '
      ORDER BY supplied.key_name
    )
    INTO v_assignments
    FROM jsonb_object_keys(p_data) AS supplied(key_name);

    EXECUTE format(
      'UPDATE public.%I AS target SET %s WHERE target.id = $1 RETURNING to_jsonb(target)',
      p_table_name,
      v_assignments
    )
    INTO v_after
    USING p_record_id, p_data;

    SELECT COALESCE(
      jsonb_object_agg(supplied.key_name, v_before -> supplied.key_name),
      '{}'::jsonb
    )
    INTO v_old_values
    FROM jsonb_object_keys(p_data) AS supplied(key_name);

    SELECT COALESCE(
      jsonb_object_agg(supplied.key_name, v_after -> supplied.key_name),
      '{}'::jsonb
    )
    INTO v_new_values
    FROM jsonb_object_keys(p_data) AS supplied(key_name);

    v_audit_record_id := p_record_id;

  ELSE
    SELECT
      string_agg(format('%I', supplied.key_name), ', ' ORDER BY supplied.key_name),
      string_agg(
        format(
          '(jsonb_populate_record(NULL::public.%I, $1)).%I',
          p_table_name,
          supplied.key_name
        ),
        ', '
        ORDER BY supplied.key_name
      )
    INTO v_columns, v_values
    FROM jsonb_object_keys(p_data) AS supplied(key_name);

    EXECUTE format(
      'INSERT INTO public.%I AS target (%s) VALUES (%s) RETURNING to_jsonb(target)',
      p_table_name,
      v_columns,
      v_values
    )
    INTO v_after
    USING p_data;

    v_new_values := v_after;

    IF p_table_name = 'directory_sources' THEN
      v_audit_record_id := (v_after ->> 'id')::uuid;
    ELSE
      v_audit_record_id := p_record_id;
    END IF;
  END IF;

  IF v_audit_record_id IS NULL OR v_after IS NULL THEN
    RAISE EXCEPTION 'لم يكتمل حفظ السجل قبل تسجيل أثر العملية.'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.directory_change_log (
    table_name,
    record_id,
    changed_by,
    old_values,
    new_values,
    reason
  )
  VALUES (
    p_table_name,
    v_audit_record_id,
    auth.uid(),
    v_old_values,
    v_new_values,
    LEFT(
      COALESCE(
        NULLIF(BTRIM(p_reason), ''),
        CASE WHEN p_operation = 'insert' THEN 'إضافة سجل من لوحة إدارة الدليل'
             ELSE 'تعديل سجل من لوحة إدارة الدليل' END
      ),
      240
    )
  )
  RETURNING id INTO v_audit_id;

  RETURN jsonb_build_object(
    'record', v_after,
    'audit_id', v_audit_id
  );
END;
$function$;
