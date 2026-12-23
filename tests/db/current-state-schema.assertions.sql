-- Current-state clean-install schema assertions.
-- This runs only against the disposable local Supabase instance created by CI.

BEGIN;

DO $current_state_assertions$
DECLARE
  v_count integer;
  v_old_admin_write_policies integer;
  v_owner_write_policies integer;
  v_old_admin_storage_write_policies integer;
  v_old_admin_write_functions integer;
  v_owner_write_functions integer;
  v_definer boolean;
  v_invoker boolean;
  v_has_lock boolean;
BEGIN
  -- Assert the required service-intake migrations by version, not a brittle
  -- global migration count that must change whenever a safe migration is added.
  SELECT count(*) INTO v_count
  FROM supabase_migrations.schema_migrations
  WHERE version IN (
    '20261129180000',
    '20261130120000',
    '20261130123000',
    '20261130124000'
  );
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'Private service intake, anonymized board, service rate-limit, and PII-guard migrations must all be installed; found % of 4', v_count;
  END IF;

  IF to_regclass('public.directory_entities') IS NULL
     OR to_regclass('public.directory_projects') IS NULL
     OR to_regclass('public.platform_sponsors') IS NULL
     OR to_regclass('public.advertiser_brand_logos') IS NULL
     OR to_regclass('private.layan_admin_requests') IS NULL
     OR to_regclass('private.layan_admin_members') IS NULL THEN
    RAISE EXCEPTION 'One or more core ASYUT AQAR current-state relations are missing';
  END IF;

  IF to_regclass('public.company_claim_requests') IS NULL
     OR to_regclass('public.company_entity_managers') IS NULL THEN
    RAISE EXCEPTION 'Company representative claim tables were not created';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.company_claim_requests'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.company_entity_managers'::regclass) THEN
    RAISE EXCEPTION 'Company claim tables must have RLS enabled';
  END IF;

  IF has_table_privilege('anon','public.company_claim_requests','SELECT')
     OR has_table_privilege('anon','public.company_claim_requests','INSERT')
     OR has_table_privilege('authenticated','public.company_claim_requests','UPDATE')
     OR has_table_privilege('authenticated','public.company_claim_requests','DELETE')
     OR has_table_privilege('authenticated','public.company_entity_managers','INSERT')
     OR has_table_privilege('authenticated','public.company_entity_managers','UPDATE')
     OR has_table_privilege('authenticated','public.company_entity_managers','DELETE') THEN
    RAISE EXCEPTION 'Company claim direct table grants exceed least-privilege design';
  END IF;

  IF NOT has_table_privilege('authenticated','public.company_claim_requests','SELECT')
     OR NOT has_table_privilege('authenticated','public.company_claim_requests','INSERT')
     OR NOT has_table_privilege('authenticated','public.company_entity_managers','SELECT') THEN
    RAISE EXCEPTION 'Company claim authenticated table grants are incomplete';
  END IF;

  SELECT p.prosecdef, p.proconfig @> ARRAY['search_path=""']
    INTO v_definer, v_has_lock
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='private' AND p.proname='company_claim_admin_review'
     AND pg_get_function_identity_arguments(p.oid)='p_id uuid, p_action text, p_note text, p_verification_method text, p_verification_note text';
  IF v_definer IS DISTINCT FROM true OR v_has_lock IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Private company claim review must be SECURITY DEFINER with an empty search_path';
  END IF;

  SELECT position('FOR UPDATE' IN pg_get_functiondef(p.oid)) > 0
    INTO v_has_lock
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='private' AND p.proname='company_claim_admin_review';
  IF v_has_lock IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Company claim approval must serialize by locking the target company row';
  END IF;

  SELECT NOT p.prosecdef
    INTO v_invoker
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='company_claim_admin_review';
  IF v_invoker IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Public company claim wrapper must be SECURITY INVOKER';
  END IF;

  IF has_function_privilege('anon','public.company_claim_admin_list()','EXECUTE')
     OR has_function_privilege('anon','public.company_claim_admin_review(uuid,text,text,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.company_claim_admin_list()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.company_claim_admin_review(uuid,text,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Company claim admin RPC EXECUTE grants are incorrect';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.advertiser_brand_logos'::regclass)
     OR has_table_privilege('anon','public.advertiser_brand_logos','SELECT')
     OR has_table_privilege('authenticated','public.advertiser_brand_logos','SELECT')
     OR has_table_privilege('authenticated','public.advertiser_brand_logos','INSERT')
     OR has_table_privilege('authenticated','public.advertiser_brand_logos','UPDATE')
     OR has_table_privilege('authenticated','public.advertiser_brand_logos','DELETE') THEN
    RAISE EXCEPTION 'Advertiser logo table must remain RLS-protected and RPC-only';
  END IF;

  IF has_table_privilege('anon','private.layan_admin_requests','SELECT')
     OR has_table_privilege('authenticated','private.layan_admin_requests','SELECT')
     OR has_table_privilege('anon','private.layan_owner_gate_backup','SELECT')
     OR has_table_privilege('authenticated','private.layan_owner_gate_backup','SELECT') THEN
    RAISE EXCEPTION 'Private admin workflow tables must not be directly exposed';
  END IF;

  -- Scope this assertion to the 13 ad/sponsor write policies explicitly
  -- converted by the owner-gate repair. Other workflows (for example, a
  -- verified directory-manager link cleanup policy) may intentionally retain
  -- an admin alternative and must not be mistaken for an ad-write bypass.
  SELECT count(*) INTO v_old_admin_write_policies
  FROM pg_policies
  WHERE schemaname='public' AND cmd <> 'SELECT'
    AND policyname = ANY(ARRAY[
      'property_offers_admin_insert_for_customer','property_offers_admin_update_all',
      'marketplace_listings_admin_insert_for_customer','marketplace_listings_admin_update_all',
      'supplier_ads_admin_insert_for_customer','supplier_ads_admin_update_all',
      'company_property_ads_admin_insert_for_customer','company_property_ads_admin_update_all',
      'partner_ad_slots_admin_insert','partner_ad_slots_admin_update_all','partner_ad_slots_admin_delete',
      'platform_sponsors_admin_insert_all','platform_sponsors_admin_update_all'
    ])
    AND (coalesce(qual,'') || coalesce(with_check,'')) ~* '(^|[^a-z_])layan_is_admin\(\)';

  SELECT count(*) INTO v_owner_write_policies
  FROM pg_policies
  WHERE schemaname='public' AND cmd <> 'SELECT'
    AND (coalesce(qual,'') || coalesce(with_check,'')) ~* 'layan_is_owner\(\)';

  SELECT count(*) INTO v_old_admin_storage_write_policies
  FROM pg_policies
  WHERE schemaname='storage' AND tablename='objects' AND cmd <> 'SELECT'
    AND policyname NOT LIKE 'directory_media_storage_%'
    AND (coalesce(qual,'') || coalesce(with_check,'')) ~* '(^|[^a-z_])layan_is_admin\(\)';

  SELECT count(*) INTO v_old_admin_write_functions
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE ((n.nspname='private' AND p.proname IN ('layan_activate_supplier_ad','layan_admin_review_property_offer'))
      OR (n.nspname='public' AND p.proname IN ('layan_reject_supplier_ad','layan_approve_free_trial_ad')))
    AND p.prosrc ILIKE '%private.layan_is_admin()%';

  SELECT count(*) INTO v_owner_write_functions
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE ((n.nspname='private' AND p.proname IN ('layan_activate_supplier_ad','layan_admin_review_property_offer'))
      OR (n.nspname='public' AND p.proname IN ('layan_reject_supplier_ad','layan_approve_free_trial_ad')))
    AND p.prosrc ILIKE '%private.layan_is_owner()%';

  SELECT count(*) INTO v_old_admin_storage_write_policies
  FROM pg_policies
  WHERE schemaname='storage' AND tablename='objects' AND cmd <> 'SELECT'
    AND policyname NOT LIKE 'directory_media_storage_%'
    AND (coalesce(qual,'') || coalesce(with_check,'')) ~* '(^|[^a-z_])layan_is_admin\(\)';

  SELECT count(*) INTO v_old_admin_write_functions
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE ((n.nspname='private' AND p.proname IN (
        'layan_activate_supplier_ad','layan_admin_review_property_offer',
        'company_entity_profile_update_admin_review','company_claim_admin_review',
        'layan_review_company_profile','company_project_request_admin_review',
        'company_project_unit_request_admin_review','property_offer_project_unit_request_admin_review'
      ))
      OR (n.nspname='public' AND p.proname IN ('layan_reject_supplier_ad','layan_approve_free_trial_ad')))
    AND p.prosrc ILIKE '%private.layan_is_admin()%';

  SELECT count(*) INTO v_owner_write_functions
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE ((n.nspname='private' AND p.proname IN (
        'layan_activate_supplier_ad','layan_admin_review_property_offer',
        'company_entity_profile_update_admin_review','company_claim_admin_review',
        'layan_review_company_profile','company_project_request_admin_review',
        'company_project_unit_request_admin_review','property_offer_project_unit_request_admin_review'
      ))
      OR (n.nspname='public' AND p.proname IN ('layan_reject_supplier_ad','layan_approve_free_trial_ad')))
    AND p.prosrc ILIKE '%private.layan_is_owner()%';

  IF v_old_admin_write_policies <> 0 OR v_owner_write_policies = 0
     OR v_old_admin_storage_write_policies <> 0
     OR v_old_admin_write_functions <> 0 OR v_owner_write_functions <> 10 THEN
    RAISE EXCEPTION 'Owner-only ad/company/project gate incomplete (public policies admin %, owner %; storage admin %; write RPCs admin %, owner %)',
      v_old_admin_write_policies, v_owner_write_policies, v_old_admin_storage_write_policies,
      v_old_admin_write_functions, v_owner_write_functions;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='layan_admin_list_admins'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='layan_admin_whoami'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='layan_admin_review_logo'
  ) THEN
    RAISE EXCEPTION 'Current admin team, owner gate, or advertiser logo RPC is missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'A public application table is missing RLS';
  END IF;

  IF (SELECT count(*) FROM storage.buckets WHERE id IN ('layan_real_estat','layan-property-documents')) <> 2
     OR (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects') <> 14 THEN
    RAISE EXCEPTION 'Storage must contain the two existing app buckets and fourteen object policies (ten baseline plus four admin/public directory-media policies)';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='directory_media_storage_admin_insert')
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='directory_media_storage_admin_read')
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='directory_media_storage_admin_delete')
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='directory_media_storage_review_read')
     OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname IN ('directory_media_storage_owner_pending_delete','directory_media_storage_owner_read','directory_media_storage_verified_upload')) THEN
    RAISE EXCEPTION 'Directory media storage must allow only admin upload/review and approved public reads';
  END IF;

  IF to_regclass('private.admin_crm_leads') IS NULL
     OR to_regclass('private.admin_crm_activities') IS NULL THEN
    RAISE EXCEPTION 'Private CRM lead and activity tables are missing';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='private.admin_crm_leads'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='private.admin_crm_activities'::regclass)
     OR has_table_privilege('anon','private.admin_crm_activities','SELECT')
     OR has_table_privilege('authenticated','private.admin_crm_activities','UPDATE')
     OR has_table_privilege('authenticated','private.admin_crm_activities','DELETE') THEN
    RAISE EXCEPTION 'Private CRM tables must remain RLS-enabled and unavailable through direct table grants';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid=t.tgrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='private' AND c.relname='admin_crm_activities'
      AND t.tgname='admin_crm_activities_append_only'
      AND NOT t.tgisinternal AND t.tgenabled='O'
      AND (t.tgtype & 16)=16 AND (t.tgtype & 8)=8
  ) THEN
    RAISE EXCEPTION 'CRM activity history must reject both UPDATE and DELETE, including lead-delete cascades';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='private' AND p.proname='layan_admin_crm_reject_activity_mutation'
      AND p.proconfig @> ARRAY['search_path=""']
      AND pg_get_functiondef(p.oid) ILIKE '%UPDATE and DELETE are prohibited%'
  ) THEN
    RAISE EXCEPTION 'CRM append-only trigger function is missing or unsafe';
  END IF;

  IF (SELECT count(*) FROM public.company_claim_requests) <> 0
     OR (SELECT count(*) FROM public.company_entity_managers) <> 0 THEN
    RAISE EXCEPTION 'Fresh schema rehearsal must not contain production company claim rows';
  END IF;
END;
$current_state_assertions$;




DO $admin_change_execution_assertions$
DECLARE
  v_definition text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='private.layan_admin_requests'::regclass
      AND conname='layan_admin_requests_status_check'
      AND pg_get_constraintdef(oid) ILIKE '%executing%'
  ) THEN
    RAISE EXCEPTION 'Admin request status constraint does not support the reserved executing state';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indexrelid='private.layan_admin_requests_one_active'::regclass
      AND i.indisunique
      AND pg_get_expr(i.indpred,i.indrelid) ILIKE '%pending%'
      AND pg_get_expr(i.indpred,i.indrelid) ILIKE '%executing%'
  ) OR to_regclass('private.layan_admin_requests_one_pending') IS NOT NULL THEN
    RAISE EXCEPTION 'Pending and executing admin requests must share one unique active-request index';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='private' AND table_name='layan_admin_requests'
      AND column_name='execution_token' AND data_type='uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='private' AND table_name='layan_admin_requests'
      AND column_name='execution_started_at' AND data_type='timestamp with time zone'
  ) THEN
    RAISE EXCEPTION 'Admin request execution reservation columns are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='private' AND table_name='layan_admin_requests'
      AND column_name='execution_started_by' AND data_type='uuid'
  ) THEN
    RAISE EXCEPTION 'Admin request execution actor audit column is missing';
  END IF;
  IF to_regprocedure('public.layan_admin_claim_change(bigint)') IS NULL
     OR to_regprocedure('public.layan_admin_finish_change(bigint,uuid,boolean,text)') IS NULL
     OR to_regprocedure('public.layan_admin_finish_change(bigint,boolean,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'Owner claim/finish RPC signatures do not enforce the execution token contract';
  END IF;
  SELECT pg_get_functiondef('public.layan_admin_claim_change(bigint)'::regprocedure) INTO v_definition;
  IF v_definition NOT ILIKE '%status = ''pending''%'
     OR v_definition NOT ILIKE '%status = ''executing''%'
     OR v_definition NOT ILIKE '%layan_is_owner%' THEN
    RAISE EXCEPTION 'Admin change claim RPC does not atomically reserve pending requests for the owner';
  END IF;
  SELECT pg_get_functiondef('public.layan_admin_request_change(text,jsonb)'::regprocedure) INTO v_definition;
  IF v_definition NOT ILIKE '%layan_admin_crm_save_lead%'
     OR v_definition NOT ILIKE '%layan_admin_review_property_offer%'
     OR v_definition NOT ILIKE '%layan_admin_review_edit%'
     OR v_definition NOT ILIKE '%layan_admin_review_logo%'
     OR v_definition NOT ILIKE '%directory_admin_mutate_with_audit%'
     OR v_definition NOT ILIKE '%company_claim_admin_review%'
     OR v_definition NOT ILIKE '%company_entity_profile_update_admin_review%'
     OR v_definition NOT ILIKE '%company_project_request_admin_review%'
     OR v_definition NOT ILIKE '%company_project_unit_request_admin_review%'
     OR v_definition NOT ILIKE '%property_offer_project_unit_request_admin_review%'
     OR v_definition NOT ILIKE '%layan_reorder_supplier_ads%'
     OR v_definition NOT ILIKE '%platform_sponsors%'
     OR v_definition NOT ILIKE '%v_resource NOT IN%'
     OR v_definition NOT ILIKE '%split_part(v_resource%'
     OR v_definition NOT ILIKE '%v_allowed_fields%'
     OR v_definition NOT ILIKE '%jsonb_object_keys(v_body)%'
     OR v_definition NOT ILIKE '%directory_entities%'
     OR v_definition NOT ILIKE '%directory_opportunity_sources%'
     OR v_definition NOT ILIKE '%select=id%'
     OR v_definition NOT ILIKE '%owner_id%'
     OR v_definition NOT ILIKE '%changed_by%' THEN
    RAISE EXCEPTION 'Admin change request RPC does not enforce its explicit resource allowlist';
  END IF;
  IF has_function_privilege('anon','public.layan_admin_claim_change(bigint)','EXECUTE')
     OR has_function_privilege('anon','public.layan_admin_finish_change(bigint,uuid,boolean,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous users must not execute owner approval claim/finish RPCs';
  END IF;
END;
$admin_change_execution_assertions$;


DO $guest_intake_assertions$
DECLARE
  v_bucket_public boolean;
BEGIN
  IF to_regclass('private.guest_property_submissions') IS NULL
     OR to_regclass('private.guest_buyer_requests') IS NULL
     OR to_regclass('private.guest_submission_rate_events') IS NULL THEN
    RAISE EXCEPTION 'Private guest intake tables are missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='private.guest_property_submissions'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='private.guest_buyer_requests'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='private.guest_submission_rate_events'::regclass) THEN
    RAISE EXCEPTION 'All private guest intake tables must have RLS enabled';
  END IF;
  IF has_table_privilege('anon','private.guest_property_submissions','SELECT')
     OR has_table_privilege('authenticated','private.guest_property_submissions','SELECT')
     OR has_table_privilege('service_role','private.guest_property_submissions','SELECT')
     OR has_table_privilege('anon','private.guest_buyer_requests','INSERT')
     OR has_table_privilege('authenticated','private.guest_buyer_requests','INSERT') THEN
    RAISE EXCEPTION 'Guest intake rows must be inaccessible through direct API table grants';
  END IF;
  SELECT public INTO v_bucket_public FROM storage.buckets WHERE id='asyut-guest-intake';
  IF v_bucket_public IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Guest upload bucket must remain private';
  END IF;
  IF has_function_privilege('anon','public.layan_guest_submit_property(uuid,jsonb,text[],text[],text)','EXECUTE')
     OR has_function_privilege('authenticated','public.layan_guest_submit_property(uuid,jsonb,text[],text[],text)','EXECUTE')
     OR has_function_privilege('anon','public.layan_guest_submit_buyer(uuid,jsonb,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.layan_guest_submit_buyer(uuid,jsonb,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Guest submission RPCs must be callable only by the trusted intake service';
  END IF;
  IF to_regprocedure('public.layan_admin_publish_guest_property_submission(uuid,text[])') IS NULL
     OR to_regprocedure('public.layan_admin_list_guest_property_submissions(integer)') IS NULL
     OR to_regprocedure('public.layan_admin_list_guest_buyer_requests(integer)') IS NULL
     OR to_regprocedure('public.layan_guest_pending_property_ids()') IS NULL THEN
    RAISE EXCEPTION 'Guest moderation RPCs are incomplete';
  END IF;
END;
$guest_intake_assertions$;


DO $guest_intake_behavior$
DECLARE
  v_property_id uuid := gen_random_uuid();
  v_buyer_id uuid := gen_random_uuid();
  v_allowed boolean;
  v_count integer;
BEGIN
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  v_allowed := public.layan_guest_take_rate_slot('property',repeat('b',64),2,60);
  IF v_allowed IS DISTINCT FROM true THEN RAISE EXCEPTION 'First guest rate slot should be available'; END IF;
  v_allowed := public.layan_guest_take_rate_slot('property',repeat('b',64),2,60);
  IF v_allowed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Second guest rate slot should be available'; END IF;
  v_allowed := public.layan_guest_take_rate_slot('property',repeat('b',64),2,60);
  IF v_allowed IS DISTINCT FROM false THEN RAISE EXCEPTION 'Guest rate limit did not reject the third request'; END IF;

  v_allowed := public.layan_guest_take_rate_slot('buyer_offer',repeat('e',64),1,60);
  IF v_allowed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Buyer-offer rate slot should be available to the trusted intake service';
  END IF;
  v_allowed := public.layan_guest_take_rate_slot('buyer_offer',repeat('e',64),1,60);
  IF v_allowed IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Buyer-offer rate limit did not reject the next request';
  END IF;

  v_allowed := public.layan_guest_take_rate_slot('service',repeat('f',64),1,60);
  IF v_allowed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Existing service rate-limit kind must remain supported';
  END IF;

  PERFORM public.layan_guest_submit_property(v_property_id,
    jsonb_build_object(
      'title','Guest intake SQL fixture','listing_purpose','بيع','property_type','شقة',
      'city','مدينة أسيوط','area','الهضبة','contact_name','زائر الاختبار',
      'contact_phone','01012345678','contact_consent',false,'status','available',
      'owner_id',gen_random_uuid(),'is_featured',true
    ),'{}'::text[],'{}'::text[],repeat('c',64));
  SELECT count(*) INTO v_count FROM private.guest_property_submissions
   WHERE id=v_property_id AND status='pending' AND contact_consent=false
     AND NOT (payload ? 'status') AND NOT (payload ? 'owner_id') AND NOT (payload ? 'is_featured');
  IF v_count <> 1 THEN RAISE EXCEPTION 'Guest property submission did not remain private and pending with privileged fields stripped'; END IF;

  PERFORM public.layan_guest_submit_buyer(v_buyer_id,
    jsonb_build_object('contact_name','باحث اختبار','contact_phone','01012345678',
      'property_type','شقة','city','مدينة أسيوط','area','','notes','طلب اختبار',
      'notifications_enabled',true,'owner_id',gen_random_uuid()),repeat('d',64));
  SELECT count(*) INTO v_count FROM private.guest_buyer_requests
   WHERE id=v_buyer_id AND status='pending' AND NOT (payload ? 'owner_id')
     AND NOT (payload ? 'notifications_enabled');
  IF v_count <> 1 THEN RAISE EXCEPTION 'Guest buyer request was not isolated in the private pending queue'; END IF;

  DELETE FROM private.guest_property_submissions WHERE id=v_property_id;
  DELETE FROM private.guest_buyer_requests WHERE id=v_buyer_id;
END;
$guest_intake_behavior$;

DO $crm_append_only_behavior$
DECLARE
  v_lead uuid;
  v_activity uuid;
  v_count integer;
BEGIN
  INSERT INTO private.admin_crm_leads (category, name)
  VALUES ('other', 'CI append-only fixture') RETURNING id INTO v_lead;
  INSERT INTO private.admin_crm_activities (lead_id, activity_type, notes)
  VALUES (v_lead, 'note', 'CI immutable timeline fixture') RETURNING id INTO v_activity;

  BEGIN
    UPDATE private.admin_crm_activities SET notes='tampered' WHERE id=v_activity;
    RAISE EXCEPTION 'CRM activity UPDATE unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    DELETE FROM private.admin_crm_activities WHERE id=v_activity;
    RAISE EXCEPTION 'CRM activity DELETE unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    DELETE FROM private.admin_crm_leads WHERE id=v_lead;
    RAISE EXCEPTION 'CRM lead deletion unexpectedly cascaded through immutable activity history';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  SELECT count(*) INTO v_count FROM private.admin_crm_activities
  WHERE id=v_activity AND lead_id=v_lead AND notes='CI immutable timeline fixture';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'CRM append-only fixture was modified or deleted';
  END IF;
  SELECT count(*) INTO v_count FROM private.admin_crm_leads WHERE id=v_lead;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'CRM lead was deleted despite immutable activity history';
  END IF;
END;
$crm_append_only_behavior$;

DO $owner_policy_assertions$
DECLARE
  v_bad text;
BEGIN
  WITH expected(policyname, cmd) AS (VALUES
    ('property_offers_admin_insert_for_customer','INSERT'),
    ('property_offers_admin_update_all','UPDATE'),
    ('marketplace_listings_admin_insert_for_customer','INSERT'),
    ('marketplace_listings_admin_update_all','UPDATE'),
    ('supplier_ads_admin_insert_for_customer','INSERT'),
    ('supplier_ads_admin_update_all','UPDATE'),
    ('company_property_ads_admin_insert_for_customer','INSERT'),
    ('company_property_ads_admin_update_all','UPDATE'),
    ('partner_ad_slots_admin_insert','INSERT'),
    ('partner_ad_slots_admin_update_all','UPDATE'),
    ('partner_ad_slots_admin_delete','DELETE'),
    ('platform_sponsors_admin_insert_all','INSERT'),
    ('platform_sponsors_admin_update_all','UPDATE')
  ), checked AS (
    SELECT e.policyname, e.cmd, p.cmd AS actual_cmd, p.qual, p.with_check
    FROM expected e LEFT JOIN pg_policies p
      ON p.schemaname='public' AND p.policyname=e.policyname
  )
  SELECT string_agg(policyname, ', ' ORDER BY policyname) INTO v_bad
  FROM checked
  WHERE actual_cmd IS DISTINCT FROM cmd
     OR (cmd IN ('UPDATE','DELETE') AND coalesce(qual,'') !~* 'layan_is_owner\(\)')
     OR (cmd IN ('INSERT','UPDATE') AND coalesce(with_check,'') !~* 'layan_is_owner\(\)')
     OR coalesce(qual,'') ~* 'layan_is_admin\(\)'
     OR coalesce(with_check,'') ~* 'layan_is_admin\(\)';
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Owner-only public ad/sponsor write policies are incomplete or unsafe: %', v_bad;
  END IF;

  WITH expected(policyname, cmd) AS (VALUES
    ('asyut_admin_upload_customer_offer_images','INSERT'),
    ('asyut_admin_replace_customer_offer_images','UPDATE'),
    ('asyut_admin_delete_customer_offer_images','DELETE')
  ), checked AS (
    SELECT e.policyname, e.cmd, p.cmd AS actual_cmd, p.qual, p.with_check
    FROM expected e LEFT JOIN pg_policies p
      ON p.schemaname='storage' AND p.tablename='objects' AND p.policyname=e.policyname
  )
  SELECT string_agg(policyname, ', ' ORDER BY policyname) INTO v_bad
  FROM checked
  WHERE actual_cmd IS DISTINCT FROM cmd
     OR (cmd IN ('UPDATE','DELETE') AND coalesce(qual,'') !~* 'layan_is_owner\(\)')
     OR (cmd IN ('INSERT','UPDATE') AND coalesce(with_check,'') !~* 'layan_is_owner\(\)')
     OR coalesce(qual,'') ~* 'layan_is_admin\(\)'
     OR coalesce(with_check,'') ~* 'layan_is_admin\(\)';
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Owner-only customer-image Storage policies are incomplete or unsafe: %', v_bad;
  END IF;
END;
$owner_policy_assertions$;


DO $admin_provider_link_assertions$
DECLARE
  v_insert_check text;
  v_delete_using text;
BEGIN
  IF to_regclass('public.marketplace_listing_provider_links') IS NULL THEN
    RAISE EXCEPTION 'Marketplace provider link table is missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='marketplace_listing_provider_links'
      AND policyname IN (
        'marketplace_listing_provider_links_verified_manager_insert',
        'marketplace_listing_provider_links_owner_delete'
      )
  ) THEN
    RAISE EXCEPTION 'Company owners or representatives still have provider-link write policies';
  END IF;

  SELECT with_check INTO v_insert_check
  FROM pg_policies
  WHERE schemaname='public' AND tablename='marketplace_listing_provider_links'
    AND policyname='marketplace_listing_provider_links_admin_insert'
    AND cmd='INSERT';
  IF v_insert_check IS NULL
     OR v_insert_check NOT ILIKE '%private.layan_is_admin%'
     OR v_insert_check NOT ILIKE '%auth.uid%' THEN
    RAISE EXCEPTION 'Provider-link creation must be limited to the authenticated administrator';
  END IF;

  SELECT qual INTO v_delete_using
  FROM pg_policies
  WHERE schemaname='public' AND tablename='marketplace_listing_provider_links'
    AND policyname='marketplace_listing_provider_links_admin_delete'
    AND cmd='DELETE';
  IF v_delete_using IS NULL
     OR v_delete_using NOT ILIKE '%private.layan_is_admin%' THEN
    RAISE EXCEPTION 'Provider-link deletion must be limited to administrators';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='marketplace_listing_provider_links'
      AND policyname='marketplace_listing_provider_links_public_read'
      AND cmd='SELECT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='marketplace_listing_provider_links'
      AND policyname='marketplace_listing_provider_links_authenticated_read'
      AND cmd='SELECT'
  ) THEN
    RAISE EXCEPTION 'Public and authenticated read policies for published provider links must remain available';
  END IF;
END;
$admin_provider_link_assertions$;

DO $directory_media_assertions$
DECLARE
  v_policy_count integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id='asyut-directory-media'
      AND public=false
      AND file_size_limit=10485760
      AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp','image/avif']::text[]
  ) THEN
    RAISE EXCEPTION 'Directory media bucket must be private, 10 MiB max, and restricted to approved image MIME types';
  END IF;

  IF to_regclass('public.directory_media_assets') IS NULL
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.directory_media_assets'::regclass) THEN
    RAISE EXCEPTION 'Directory media metadata table or RLS is missing';
  END IF;

  IF has_table_privilege('anon','public.directory_media_assets','INSERT')
     OR has_table_privilege('anon','public.directory_media_assets','UPDATE')
     OR has_table_privilege('anon','public.directory_media_assets','DELETE')
     OR NOT has_table_privilege('authenticated','public.directory_media_assets','SELECT')
     OR NOT has_table_privilege('authenticated','public.directory_media_assets','INSERT')
     OR has_table_privilege('authenticated','public.directory_media_assets','TRUNCATE')
     OR NOT has_column_privilege('authenticated','public.directory_media_assets','status','UPDATE') THEN
    RAISE EXCEPTION 'Directory media table grants do not match the reviewed RLS model';
  END IF;

  SELECT count(*) INTO v_policy_count
  FROM pg_policies
  WHERE (schemaname='public' AND tablename='directory_media_assets'
         AND policyname LIKE 'directory_media_%')
     OR (schemaname='storage' AND tablename='objects'
         AND policyname LIKE 'directory_media_storage_%');
  IF v_policy_count <> 9 THEN
    RAISE EXCEPTION 'Expected the admin-only directory media metadata and Storage RLS policy set (9 policies); found %',v_policy_count;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='directory_media_storage_review_read'
      AND coalesce(qual,'') ~* 'layan_is_admin'
  ) THEN
    RAISE EXCEPTION 'Anonymous approved-media read policy must not invoke a private admin authorization function';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='directory_media_storage_admin_read'
      AND roles @> ARRAY['authenticated']::name[]
      AND coalesce(qual,'') ~* 'layan_is_admin'
  ) THEN
    RAISE EXCEPTION 'Administrator review read policy is missing or not restricted to authenticated users';
  END IF;
END;
$directory_media_assertions$;


DO $service_matching_private_assertions$
DECLARE
  v_definition text;
BEGIN
  IF to_regclass('private.service_matching_requests') IS NULL
     OR to_regclass('private.service_matching_offers') IS NULL THEN
    RAISE EXCEPTION 'Private service-matching request and offer tables are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_attribute src ON src.attrelid=c.conrelid AND src.attnum=ANY(c.conkey)
    JOIN pg_attribute dst ON dst.attrelid=c.confrelid AND dst.attnum=ANY(c.confkey)
    WHERE c.contype='f'
      AND c.conrelid='private.service_matching_offers'::regclass
      AND c.confrelid='public.directory_entities'::regclass
      AND src.attname='provider_entity_id'
      AND dst.attname='id'
      AND c.confdeltype='n'
  ) THEN
    RAISE EXCEPTION 'Service-matching offers must reuse existing directory profiles and preserve the snapshot when a profile is removed';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='private.service_matching_requests'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='private.service_matching_offers'::regclass) THEN
    RAISE EXCEPTION 'Service-matching customer data and offers must both have RLS enabled';
  END IF;

  IF has_table_privilege('anon','private.service_matching_requests','SELECT')
     OR has_table_privilege('authenticated','private.service_matching_requests','SELECT')
     OR has_table_privilege('service_role','private.service_matching_requests','SELECT')
     OR has_table_privilege('anon','private.service_matching_offers','SELECT')
     OR has_table_privilege('authenticated','private.service_matching_offers','SELECT')
     OR has_table_privilege('service_role','private.service_matching_offers','SELECT') THEN
    RAISE EXCEPTION 'Service-matching private tables must not be directly readable through API roles';
  END IF;

  IF has_function_privilege('anon','public.layan_service_matching_submit(uuid,jsonb,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.layan_service_matching_submit(uuid,jsonb,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.layan_service_matching_submit(uuid,jsonb,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Service-matching intake RPC must be callable only by the trusted service role';
  END IF;

  IF has_function_privilege('anon','public.layan_admin_list_service_matching_requests(text,integer)','EXECUTE')
     OR has_function_privilege('anon','public.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text,uuid)','EXECUTE')
     OR has_function_privilege('anon','public.layan_admin_update_service_matching_status(uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.layan_admin_list_service_matching_offers(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_list_service_matching_requests(text,integer)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text,uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_update_service_matching_status(uuid,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_list_service_matching_offers(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Service-matching admin RPC grants are incomplete or exposed to anonymous callers';
  END IF;

  SELECT pg_get_functiondef('private.layan_admin_list_service_matching_requests(text,integer)'::regprocedure) INTO v_definition;
  IF v_definition NOT ILIKE '%private.layan_is_admin%' THEN
    RAISE EXCEPTION 'Service-matching request listing is missing its server-side admin authorization check';
  END IF;
  SELECT pg_get_functiondef('private.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text,uuid)'::regprocedure) INTO v_definition;
  IF v_definition NOT ILIKE '%private.layan_is_admin%' THEN
    RAISE EXCEPTION 'Service-matching offer creation is missing its server-side admin authorization check';
  END IF;
  SELECT pg_get_functiondef('private.layan_admin_update_service_matching_status(uuid,text,text)'::regprocedure) INTO v_definition;
  IF v_definition NOT ILIKE '%private.layan_is_admin%' THEN
    RAISE EXCEPTION 'Service-matching status update is missing its server-side admin authorization check';
  END IF;
  SELECT pg_get_functiondef('private.layan_admin_list_service_matching_offers(uuid)'::regprocedure) INTO v_definition;
  IF v_definition NOT ILIKE '%private.layan_is_admin%' THEN
    RAISE EXCEPTION 'Service-matching offer listing is missing its server-side admin authorization check';
  END IF;
END;
$service_matching_private_assertions$;


DO $buyer_publication_consent_assertions$
DECLARE
  v_private_request_id uuid := gen_random_uuid();
  v_consented_request_id uuid := gen_random_uuid();
  v_publication_count integer;
  v_consent boolean;
  v_consent_at timestamptz;
  v_definition text;
BEGIN
  IF to_regclass('private.guest_buyer_publications') IS NULL
     OR to_regclass('private.guest_buyer_offers') IS NULL THEN
    RAISE EXCEPTION 'Buyer publication and offer tables are missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='private.guest_buyer_publications'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='private.guest_buyer_offers'::regclass)
     OR has_table_privilege('anon','private.guest_buyer_publications','SELECT')
     OR has_table_privilege('authenticated','private.guest_buyer_publications','SELECT')
     OR has_table_privilege('anon','private.guest_buyer_offers','SELECT')
     OR has_table_privilege('authenticated','private.guest_buyer_offers','SELECT') THEN
    RAISE EXCEPTION 'Buyer publication and offer records must remain private and RLS-protected';
  END IF;
  IF to_regprocedure('public.layan_admin_list_guest_buyer_requests_with_publication(integer)') IS NULL
     OR NOT has_function_privilege('anon','public.layan_guest_list_public_buyer_requests(integer)','EXECUTE')
     OR has_function_privilege('anon','public.layan_admin_list_guest_buyer_requests_with_publication(integer)','EXECUTE')
     OR has_function_privilege('authenticated','public.layan_guest_submit_buyer(uuid,jsonb,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Buyer public listing and admin-only request RPC permissions are incorrect';
  END IF;

  IF to_regprocedure('public.layan_admin_list_guest_buyer_publication_candidates(integer)') IS NULL
     OR has_function_privilege('anon','public.layan_admin_list_guest_buyer_publication_candidates(integer)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_list_guest_buyer_publication_candidates(integer)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.layan_admin_list_guest_buyer_publication_candidates(integer)','EXECUTE') THEN
    RAISE EXCEPTION 'Buyer publication candidate review RPC must be denied to anon and available to authenticated/service_role';
  END IF;

  SELECT pg_get_functiondef('public.layan_admin_publish_guest_buyer_request(uuid,text)'::regprocedure)
    INTO v_definition;
  IF v_definition NOT ILIKE '%public_listing_consent is distinct from true%'
     OR v_definition NOT ILIKE '%private.layan_is_admin%' THEN
    RAISE EXCEPTION 'Publishing a buyer summary must require explicit consent and an admin session';
  END IF;

  IF to_regprocedure('public.layan_admin_review_guest_buyer_request(uuid,text,text)') IS NULL
     OR has_function_privilege('anon','public.layan_admin_review_guest_buyer_request(uuid,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_review_guest_buyer_request(uuid,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Private buyer request review RPC must exist and be unavailable to anonymous users';
  END IF;
  SELECT pg_get_functiondef('public.layan_admin_review_guest_buyer_request(uuid,text,text)'::regprocedure)
    INTO v_definition;
  IF v_definition NOT ILIKE '%private.layan_is_admin%'
     OR v_definition NOT ILIKE '%contacted%'
     OR v_definition NOT ILIKE '%rejected%'
     OR v_definition NOT ILIKE '%reviewed_by%' THEN
    RAISE EXCEPTION 'Private buyer request review RPC must enforce admin-only status transitions and record the reviewer';
  END IF;

  PERFORM set_config('request.jwt.claim.role','service_role',true);
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);

  -- No checkbox/consent means the new request remains private and unpublished.
  PERFORM public.layan_guest_submit_buyer(v_private_request_id,
    jsonb_build_object('contact_name','باحث اختبار خاص','contact_phone','01012345678',
      'property_type','أرض مباني','city','مدينة أسيوط','area','الهضبة',
      'notes','طلب اختبار خاص','owner_id',gen_random_uuid()),
    repeat('e',64));

  SELECT public_listing_consent INTO v_consent
  FROM private.guest_buyer_requests WHERE id=v_private_request_id;
  SELECT count(*) INTO v_publication_count
  FROM private.guest_buyer_publications WHERE request_id=v_private_request_id;
  IF v_consent IS DISTINCT FROM false OR v_publication_count <> 0 THEN
    RAISE EXCEPTION 'A buyer request without consent must stay private with no public publication';
  END IF;

  -- Explicit consent is recorded, but publication still waits for admin approval.
  PERFORM public.layan_guest_submit_buyer(v_consented_request_id,
    jsonb_build_object('contact_name','باحث وافق على الملخص','contact_phone','01012345678',
      'property_type','شقة','city','مدينة أسيوط','area','الهلالي',
      'notes','الغرض من العقار: شراء','public_listing_consent',true,
      'owner_id',gen_random_uuid()),
    repeat('f',64));

  SELECT public_listing_consent,public_listing_consent_at
    INTO v_consent,v_consent_at
  FROM private.guest_buyer_requests WHERE id=v_consented_request_id;
  SELECT count(*) INTO v_publication_count
  FROM private.guest_buyer_publications WHERE request_id=v_consented_request_id;
  IF v_consent IS DISTINCT FROM true OR v_consent_at IS NULL OR v_publication_count <> 0 THEN
    RAISE EXCEPTION 'Explicit consent must be recorded without bypassing admin approval';
  END IF;

  DELETE FROM private.guest_buyer_publications
   WHERE request_id IN (v_private_request_id,v_consented_request_id);
  DELETE FROM private.guest_buyer_requests
   WHERE id IN (v_private_request_id,v_consented_request_id);
END;
$buyer_publication_consent_assertions$;

DO $buyer_review_authorization_assertions$
DECLARE
  v_is_admin boolean;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
  SELECT private.layan_is_admin() INTO v_is_admin;
  IF v_is_admin IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'The buyer-review CI subject must not have admin privileges';
  END IF;

  BEGIN
    PERFORM public.layan_admin_review_guest_buyer_request(
      '00000000-0000-4000-8000-000000000002'::uuid,'contacted',null
    );
  EXCEPTION WHEN insufficient_privilege THEN
    RETURN;
  END;

  RAISE EXCEPTION 'A non-admin authenticated user unexpectedly executed the buyer-review RPC';
END;
$buyer_review_authorization_assertions$;

DO $guest_admin_context_authorization_assertions$
DECLARE
  v_role text;
BEGIN
  IF to_regprocedure('private.layan_is_owner()') IS NULL
     OR to_regprocedure('public.layan_admin_whoami()') IS NULL
     OR has_function_privilege('anon','public.layan_admin_whoami()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_whoami()','EXECUTE') THEN
    RAISE EXCEPTION 'Guest-intake admin role helpers are missing or exposed to anonymous users';
  END IF;

  PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000097',true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000097","role":"authenticated"}',true);

  SELECT public.layan_admin_whoami() INTO v_role;
  IF v_role IS DISTINCT FROM 'none' THEN
    RAISE EXCEPTION 'A non-admin authenticated user returned guest-admin role %',v_role;
  END IF;

  BEGIN
    PERFORM * FROM public.layan_admin_list_guest_property_submissions(10);
    RAISE EXCEPTION 'A non-admin authenticated user read the private guest-property queue';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.layan_admin_publish_guest_property_submission(
      '00000000-0000-4000-8000-000000000096'::uuid,ARRAY[]::text[]
    );
    RAISE EXCEPTION 'A non-owner authenticated user published a guest property';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.layan_admin_reject_guest_property_submission(
      '00000000-0000-4000-8000-000000000096'::uuid,'test'
    );
    RAISE EXCEPTION 'A non-owner authenticated user rejected a guest property';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$guest_admin_context_authorization_assertions$;


DO $property_offer_payment_null_regression$
DECLARE
  v_offer public.property_offers;
  v_after public.property_offers;
  v_clean jsonb;
BEGIN
  INSERT INTO public.property_offers (
    title, down_payment, assignment_fee, assignment_fee_percentage,
    transfer_fee, discount_amount, discount_percent, image_urls
  ) VALUES (
    'CI regression: required property payment values', 125000, 700, 2,
    1500, 2500, 1.5, '[]'::jsonb
  )
  RETURNING * INTO v_offer;

  v_clean := private.layan_clean_offer_changes(
    v_offer,
    jsonb_build_object(
      'title', 'CI regression: sanitized changes',
      'down_payment', NULL,
      'assignment_fee', NULL,
      'assignment_fee_percentage', NULL,
      'transfer_fee', NULL,
      'discount_amount', NULL,
      'discount_percent', NULL
    )
  );

  IF v_clean ?| ARRAY[
    'down_payment','assignment_fee','assignment_fee_percentage',
    'transfer_fee','discount_amount','discount_percent'
  ] THEN
    RAISE EXCEPTION 'Null required payment values must be omitted from pending edits';
  END IF;

  PERFORM private.layan_apply_offer_changes(v_offer.id, v_clean);
  SELECT * INTO v_after FROM public.property_offers WHERE id = v_offer.id;
  IF v_after.down_payment IS DISTINCT FROM 125000::numeric
     OR v_after.assignment_fee IS DISTINCT FROM 700::numeric
     OR v_after.assignment_fee_percentage IS DISTINCT FROM 2::numeric
     OR v_after.transfer_fee IS DISTINCT FROM 1500::numeric
     OR v_after.discount_amount IS DISTINCT FROM 2500::numeric
     OR v_after.discount_percent IS DISTINCT FROM 1.5::numeric THEN
    RAISE EXCEPTION 'Approval must preserve all existing required payment values when edits contain null';
  END IF;

  v_clean := private.layan_clean_offer_changes(
    v_after,
    jsonb_build_object('down_payment', 0, 'assignment_fee', 0)
  );
  IF v_clean ->> 'down_payment' IS DISTINCT FROM '0'
     OR v_clean ->> 'assignment_fee' IS DISTINCT FROM '0' THEN
    RAISE EXCEPTION 'Explicit zero payment values must remain valid requested changes';
  END IF;
END;
$property_offer_payment_null_regression$;

DO $unified_content_placements_assertions$
DECLARE
  v_count integer;
  v_security_definer boolean;
  v_anon_admin_rpc boolean;
  v_auth_admin_rpc boolean;
  v_trigger_count integer;
BEGIN
  IF to_regclass('public.content_placements') IS NULL THEN
    RAISE EXCEPTION 'Unified public content placements table was not created';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.content_placements'::regclass) THEN
    RAISE EXCEPTION 'Content placements must have row-level security enabled';
  END IF;
  SELECT count(*) INTO v_count
  FROM pg_constraint
  WHERE conrelid='public.content_placements'::regclass
    AND conname IN (
      'content_placements_exactly_one_target',
      'content_placements_target_placement_match',
      'content_placements_publication_dates_check'
    );
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Typed content placement checks are incomplete; found % of 3', v_count;
  END IF;
  SELECT count(*) INTO v_count
  FROM pg_indexes
  WHERE schemaname='public' AND tablename='content_placements'
    AND indexname IN (
      'content_placements_property_offer_key',
      'content_placements_marketplace_listing_key',
      'content_placements_company_profile_key',
      'content_placements_directory_entity_key',
      'content_placements_directory_project_key',
      'content_placements_directory_area_key',
      'content_placements_directory_opportunity_key'
    );
  IF v_count <> 7 THEN
    RAISE EXCEPTION 'Every typed target needs a unique per-placement index; found % of 7', v_count;
  END IF;
  IF NOT has_column_privilege('anon','public.content_placements','placement_key','SELECT')
     OR NOT has_column_privilege('anon','public.content_placements','sort_order','SELECT')
     OR NOT has_column_privilege('authenticated','public.content_placements','is_active','SELECT') THEN
    RAISE EXCEPTION 'Public placement metadata SELECT grants are incomplete';
  END IF;
  IF has_column_privilege('anon','public.content_placements','created_by','SELECT')
     OR has_column_privilege('anon','public.content_placements','created_at','SELECT') THEN
    RAISE EXCEPTION 'Public placement metadata must not expose actor IDs or audit timestamps';
  END IF;
  IF has_table_privilege('anon','public.content_placements','INSERT')
     OR has_table_privilege('anon','public.content_placements','UPDATE')
     OR has_table_privilege('anon','public.content_placements','DELETE') THEN
    RAISE EXCEPTION 'Anonymous users must never write content placements';
  END IF;
  IF NOT has_table_privilege('authenticated','public.content_placements','INSERT')
     OR NOT has_table_privilege('authenticated','public.content_placements','UPDATE')
     OR NOT has_table_privilege('authenticated','public.content_placements','DELETE') THEN
    RAISE EXCEPTION 'Authenticated role needs table write grants so RLS can enforce admin-only writes';
  END IF;
  SELECT prosecdef INTO v_security_definer
  FROM pg_proc
  WHERE oid='public.admin_save_content_placements(text,text,jsonb)'::regprocedure;
  IF v_security_definer IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'The content placement save RPC must remain SECURITY INVOKER';
  END IF;
  v_anon_admin_rpc := has_function_privilege('anon','public.admin_save_content_placements(text,text,jsonb)','EXECUTE');
  v_auth_admin_rpc := has_function_privilege('authenticated','public.admin_save_content_placements(text,text,jsonb)','EXECUTE');
  IF v_anon_admin_rpc OR NOT v_auth_admin_rpc THEN
    RAISE EXCEPTION 'The admin save RPC must be executable only by authenticated sessions';
  END IF;
  SELECT count(*) INTO v_count
  FROM pg_policies
  WHERE schemaname='public' AND tablename='content_placements'
    AND policyname IN ('content_placements_public_read','content_placements_admin_all');
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Public read and admin-only RLS policies must both exist';
  END IF;
  SELECT count(*) INTO v_trigger_count
  FROM pg_trigger
  WHERE NOT tgisinternal
    AND tgname IN (
      'content_placements_seed_property_defaults',
      'content_placements_seed_marketplace_defaults',
      'content_placements_seed_company_defaults',
      'content_placements_seed_entity_defaults',
      'content_placements_seed_project_defaults',
      'content_placements_seed_area_defaults',
      'content_placements_seed_opportunity_defaults'
    );
  IF v_trigger_count <> 7 THEN
    RAISE EXCEPTION 'All seven published content types must maintain default placements; found % of 7', v_trigger_count;
  END IF;
  BEGIN
    INSERT INTO public.content_placements(placement_key) VALUES ('offers');
    RAISE EXCEPTION 'A placement without a typed content target was unexpectedly accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000099',true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000099","role":"authenticated"}',true);
  IF private.layan_is_admin() IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Content placement CI authorization subject must not be an admin';
  END IF;
  BEGIN
    PERFORM public.admin_save_content_placements('property_offer','1','[]'::jsonb);
    RAISE EXCEPTION 'A non-admin authenticated user unexpectedly modified content placements';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$unified_content_placements_assertions$;

DO $building_property_details_assertions$
DECLARE
  v_count integer;
  v_hardened boolean;
BEGIN
  SELECT count(*) INTO v_count
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'property_offers'
    AND column_name IN ('building_floors','building_units_count','building_available_units_count')
    AND data_type = 'integer';
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Building/tower listing columns are missing or have the wrong type; found % of 3', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_constraint
  WHERE conrelid = 'public.property_offers'::regclass
    AND conname IN (
      'property_offers_building_floors_check',
      'property_offers_building_units_count_check',
      'property_offers_building_available_units_count_check',
      'property_offers_building_available_le_total_check',
      'property_offers_building_details_type_check'
    );
  IF v_count <> 5 THEN
    RAISE EXCEPTION 'All five building detail constraints must be installed; found % of 5', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_constraint
  WHERE conrelid = 'public.buyer_preferences'::regclass
    AND conname = 'buyer_preferences_property_type_check'
    AND pg_get_constraintdef(oid) LIKE '%عمارة%'
    AND pg_get_constraintdef(oid) LIKE '%برج%'
    AND pg_get_constraintdef(oid) LIKE '%عمارة سكنية%';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Buyer preferences must accept building and tower while preserving the legacy residential-building choice';
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_trigger
  WHERE NOT tgisinternal
    AND tgrelid = 'private.guest_property_submissions'::regclass
    AND tgname = 'guest_property_copy_building_details_to_offer';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Guest publication must copy building details through its private submission trigger';
  END IF;

  SELECT coalesce(bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=""']), false)
  INTO v_hardened
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'private'
    AND p.proname = 'layan_copy_guest_building_details_to_offer';
  IF v_hardened IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'The private guest building-details trigger function must be SECURITY DEFINER with an empty search_path';
  END IF;
END;
$building_property_details_assertions$;


DO $property_text_details_and_video_assertions$
DECLARE
  v_count integer;
  v_hardened boolean;
  v_definition text;
BEGIN
  SELECT count(*) INTO v_count
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='property_offers'
    AND (
      (column_name IN ('area_details','bedrooms_details','price_details','video_url') AND data_type='text')
      OR (column_name='area_m2' AND data_type='numeric')
      OR (column_name='bedrooms' AND data_type='integer')
      OR (column_name='total_price' AND data_type='numeric')
    );
  IF v_count <> 7 THEN
    RAISE EXCEPTION 'Descriptive fields must be text while area, bedrooms and price remain numeric; found % of 7', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_constraint
  WHERE conrelid='public.property_offers'::regclass
    AND conname IN (
      'property_offers_area_details_length_check',
      'property_offers_bedrooms_details_length_check',
      'property_offers_price_details_length_check',
      'property_offers_video_url_check'
    );
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'Property text/video constraints are incomplete; found % of 4', v_count;
  END IF;

  IF NOT (
    private.layan_offer_editable_fields() @> ARRAY[
      'area_details','bedrooms_details','price_details','video_url'
    ]::text[]
  ) THEN
    RAISE EXCEPTION 'Owner edits must allow all new descriptive/video fields';
  END IF;

  SELECT coalesce(bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=""']), false)
    INTO v_hardened
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='private'
    AND p.proname='layan_copy_guest_property_text_details';
  IF v_hardened IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Guest property detail copy trigger must remain SECURITY DEFINER with an empty search_path';
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_trigger
  WHERE NOT tgisinternal
    AND tgrelid='private.guest_property_submissions'::regclass
    AND tgname='guest_property_copy_text_details_to_offer';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Guest property text/video copy trigger is missing';
  END IF;

  SELECT pg_get_functiondef('private.layan_clean_offer_changes(public.property_offers,jsonb)'::regprocedure)
    INTO v_definition;
  IF v_definition NOT ILIKE '%video_url%'
     OR v_definition NOT ILIKE '%youtu%'
     OR v_definition NOT ILIKE '%videos%' THEN
    RAISE EXCEPTION 'Owner edit sanitizer must validate YouTube links and owner-scoped MP4 paths';
  END IF;
END;
$property_text_details_and_video_assertions$;

DO $supplier_ad_company_links_assertions$
DECLARE
  v_count integer;
  v_security_definer boolean;
  v_target_constraint text;
BEGIN
  IF to_regclass('public.supplier_ad_company_links') IS NULL THEN
    RAISE EXCEPTION 'Private sponsored-ad company link table is missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.supplier_ad_company_links'::regclass) THEN
    RAISE EXCEPTION 'Sponsored-ad company links must have RLS enabled';
  END IF;
  IF NOT has_table_privilege('authenticated','public.supplier_ad_company_links','SELECT')
     OR has_table_privilege('anon','public.supplier_ad_company_links','SELECT')
     OR has_table_privilege('anon','public.supplier_ad_company_links','INSERT')
     OR has_table_privilege('anon','public.supplier_ad_company_links','UPDATE')
     OR has_table_privilege('anon','public.supplier_ad_company_links','DELETE') THEN
    RAISE EXCEPTION 'Sponsored-ad company links must be readable only by authenticated admins, never anonymous users';
  END IF;
  IF has_table_privilege('authenticated','public.supplier_ad_company_links','INSERT')
     OR has_table_privilege('authenticated','public.supplier_ad_company_links','UPDATE')
     OR has_table_privilege('authenticated','public.supplier_ad_company_links','DELETE') THEN
    RAISE EXCEPTION 'Association writes must go through the owner-approval-aware admin RPC, not direct table access';
  END IF;
  SELECT count(*) INTO v_count
  FROM pg_policies
  WHERE schemaname='public' AND tablename='supplier_ad_company_links'
    AND policyname='supplier_ad_company_links_admin_read'
    AND cmd='SELECT';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Sponsored-ad company links require exactly one admin-only SELECT policy';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid='public.supplier_ads'::regclass
      AND attname IN ('company_profile_id','directory_entity_id')
      AND attnum > 0 AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Company link identifiers must not be added to the public supplier_ads table';
  END IF;
  SELECT prosecdef INTO v_security_definer
  FROM pg_proc
  WHERE oid='public.layan_admin_companies_for_sponsored_ads()'::regprocedure;
  IF v_security_definer IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Company selection RPC must be SECURITY DEFINER with an explicit admin check';
  END IF;
  IF has_function_privilege('anon','public.layan_admin_companies_for_sponsored_ads()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_companies_for_sponsored_ads()','EXECUTE') THEN
    RAISE EXCEPTION 'Company selection RPC must not be callable anonymously';
  END IF;
  SELECT prosecdef INTO v_security_definer
  FROM pg_proc
  WHERE oid='public.layan_admin_set_supplier_ad_company_link(uuid,uuid,uuid)'::regprocedure;
  IF v_security_definer IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Association write RPC must be SECURITY DEFINER and route through admin approval';
  END IF;
  IF has_function_privilege('anon','public.layan_admin_set_supplier_ad_company_link(uuid,uuid,uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_set_supplier_ad_company_link(uuid,uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Association write RPC must not be callable anonymously';
  END IF;
  IF has_function_privilege('authenticated','private.layan_admin_perform(text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Private admin action executor must not be directly executable by authenticated users';
  END IF;

  SELECT pg_get_constraintdef(oid) INTO v_target_constraint
  FROM pg_constraint
  WHERE conrelid='private.layan_admin_requests'::regclass
    AND conname='layan_admin_requests_target_check';
  IF v_target_constraint IS NULL
     OR position('512' IN v_target_constraint) = 0
     OR position('80' IN v_target_constraint) = 0
     OR position('set_supplier_ad_company_link' IN v_target_constraint) = 0 THEN
    RAISE EXCEPTION 'Owner-approval target constraint must allow a bounded JSON key only for sponsored-ad company links while preserving the 80-character limit for existing actions';
  END IF;
END;
$supplier_ad_company_links_assertions$;

DO $guest_service_intake_assertions$
DECLARE
  v_rls boolean;
  v_nullable text;
  v_definition text;
  v_submission_id uuid := gen_random_uuid();
  v_payload jsonb := jsonb_build_object(
    'category','مواد البناء والتشطيب',
    'listing_type','خدمة',
    'title','خدمة اختبار آمنة',
    'description','خدمات تشطيب وصيانة تجريبية داخل محافظة أسيوط.',
    'city','مدينة أسيوط',
    'contact_name','زائر اختبار',
    'contact_phone','01012345678',
    'contact_public_consent',false,
    'details','{}'::jsonb
  );
  v_rows integer;
BEGIN
  IF to_regclass('private.guest_service_submissions') IS NULL THEN
    RAISE EXCEPTION 'Private guest service submission table is missing';
  END IF;
  SELECT relrowsecurity INTO v_rls
    FROM pg_class WHERE oid='private.guest_service_submissions'::regclass;
  IF v_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Guest service submissions must have RLS enabled';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname='private' AND tablename='guest_service_submissions'
  ) THEN
    RAISE EXCEPTION 'Guest service submissions must not have direct client RLS policies';
  END IF;
  IF has_table_privilege('anon','private.guest_service_submissions','SELECT')
     OR has_table_privilege('authenticated','private.guest_service_submissions','SELECT')
     OR has_table_privilege('service_role','private.guest_service_submissions','SELECT')
     OR has_table_privilege('anon','private.guest_service_submissions','INSERT')
     OR has_table_privilege('authenticated','private.guest_service_submissions','INSERT') THEN
    RAISE EXCEPTION 'Guest service submission data must not be directly readable or writable by client/service roles';
  END IF;

  SELECT is_nullable INTO v_nullable
    FROM information_schema.columns
   WHERE table_schema='public' AND table_name='marketplace_listings' AND column_name='owner_id';
  IF v_nullable IS DISTINCT FROM 'YES' THEN
    RAISE EXCEPTION 'Marketplace owner_id must allow reviewed guest service listings without a fabricated auth account';
  END IF;
  SELECT is_nullable INTO v_nullable
    FROM information_schema.columns
   WHERE table_schema='public' AND table_name='marketplace_listings' AND column_name='contact_phone';
  IF v_nullable IS DISTINCT FROM 'YES' THEN
    RAISE EXCEPTION 'Marketplace contact_phone must allow service ads with no public-contact consent';
  END IF;
  IF has_table_privilege('anon','public.marketplace_listings','INSERT') THEN
    RAISE EXCEPTION 'Anonymous visitors must never insert directly into public marketplace listings';
  END IF;

  SELECT pg_get_constraintdef(oid) INTO v_definition
    FROM pg_constraint
   WHERE conrelid='private.guest_submission_rate_events'::regclass
     AND conname='guest_submission_rate_events_submission_kind_check';
  IF v_definition IS NULL OR position('buyer_offer' IN v_definition)=0
     OR position('service' IN v_definition)=0 THEN
    RAISE EXCEPTION 'Service intake must preserve both existing buyer_offer and service rate-limit categories';
  END IF;

  IF has_function_privilege('anon','public.layan_guest_submit_service(uuid,jsonb,text[],text)','EXECUTE')
     OR has_function_privilege('authenticated','public.layan_guest_submit_service(uuid,jsonb,text[],text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.layan_guest_submit_service(uuid,jsonb,text[],text)','EXECUTE') THEN
    RAISE EXCEPTION 'Guest service submission RPC must be callable only by the trusted intake service';
  END IF;
  IF has_function_privilege('anon','public.layan_guest_get_service_submission(uuid)','EXECUTE')
     OR has_function_privilege('authenticated','public.layan_guest_get_service_submission(uuid)','EXECUTE')
     OR has_function_privilege('anon','public.layan_guest_pending_service_ids()','EXECUTE')
     OR has_function_privilege('authenticated','public.layan_guest_pending_service_ids()','EXECUTE') THEN
    RAISE EXCEPTION 'Private guest service lookup and cleanup RPCs must not be callable by clients';
  END IF;
  IF has_function_privilege('anon','public.layan_admin_list_guest_service_submissions(integer)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_list_guest_service_submissions(integer)','EXECUTE') THEN
    RAISE EXCEPTION 'Guest service admin list must be callable only by authenticated admin sessions';
  END IF;
  IF has_function_privilege('anon','public.layan_admin_publish_guest_service_submission(uuid,text[])','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_publish_guest_service_submission(uuid,text[])','EXECUTE')
     OR has_function_privilege('anon','public.layan_admin_reject_guest_service_submission(uuid,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.layan_admin_reject_guest_service_submission(uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Guest service review RPCs must not be callable anonymously';
  END IF;

  SELECT pg_get_functiondef('public.layan_admin_publish_guest_service_submission(uuid,text[])'::regprocedure)
    INTO v_definition;
  IF v_definition NOT ILIKE '%private.layan_is_owner()%'
     OR v_definition NOT ILIKE '%contact_public_consent%'
     OR v_definition NOT ILIKE '%ELSE NULL%' THEN
    RAISE EXCEPTION 'Only the platform owner may publish guest services and the phone must stay NULL without public consent';
  END IF;

  PERFORM set_config('request.jwt.claim.role','service_role',true);
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  PERFORM public.layan_guest_submit_service(v_submission_id,v_payload,'{}'::text[],repeat('a',64));
  PERFORM public.layan_guest_submit_service(v_submission_id,v_payload,'{}'::text[],repeat('a',64));
  SELECT count(*) INTO v_rows
    FROM private.guest_service_submissions
   WHERE id=v_submission_id AND contact_public_consent=false;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'Repeated guest service requests from the same fingerprint must be idempotent';
  END IF;
  BEGIN
    PERFORM public.layan_guest_submit_service(v_submission_id,v_payload,'{}'::text[],repeat('b',64));
    RAISE EXCEPTION 'A guest service submission ID must not be reusable by another fingerprint';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
END
$guest_service_intake_assertions$;


DO $exchange_listing_purpose_assertions$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO v_definition
    FROM pg_constraint
   WHERE conrelid='public.property_offers'::regclass
     AND conname='property_offers_listing_purpose_check';

  IF v_definition IS NULL
     OR position('بيع' IN v_definition)=0
     OR position('إيجار' IN v_definition)=0
     OR position('تنازل' IN v_definition)=0
     OR position('استبدال' IN v_definition)=0 THEN
    RAISE EXCEPTION 'Property offers must allow sale, rental, assignment, and exchange transaction purposes; constraint: %', v_definition;
  END IF;
END
$exchange_listing_purpose_assertions$;

DO $exchange_listing_purpose_assertions$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO v_definition
    FROM pg_constraint
   WHERE conrelid='public.property_offers'::regclass
     AND conname='property_offers_listing_purpose_check';

  IF v_definition IS NULL
     OR position('بيع' IN v_definition)=0
     OR position('إيجار' IN v_definition)=0
     OR position('تنازل' IN v_definition)=0
     OR position('استبدال' IN v_definition)=0 THEN
    RAISE EXCEPTION 'Property offers must allow sale, rental, assignment, and exchange transaction purposes';
  END IF;
END
$exchange_listing_purpose_assertions$;

ROLLBACK;
