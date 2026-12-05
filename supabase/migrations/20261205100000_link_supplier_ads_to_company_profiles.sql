-- ASYUT AQAR: link sponsored advertisements to an existing company file.
-- Private association table: public supplier-ad reads never expose company-file IDs.
-- Additive only; no existing ads, company records, RLS, Auth, or Production data are changed by this file.

CREATE TABLE IF NOT EXISTS public.supplier_ad_company_links (
  supplier_ad_id uuid PRIMARY KEY
    REFERENCES public.supplier_ads(id) ON DELETE CASCADE,
  company_profile_id uuid
    REFERENCES public.company_profiles(id) ON DELETE CASCADE,
  directory_entity_id uuid
    REFERENCES public.directory_entities(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_ad_company_links_one_company
    CHECK (num_nonnulls(company_profile_id, directory_entity_id) = 1)
);

CREATE INDEX IF NOT EXISTS supplier_ad_company_links_profile_idx
  ON public.supplier_ad_company_links(company_profile_id)
  WHERE company_profile_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS supplier_ad_company_links_entity_idx
  ON public.supplier_ad_company_links(directory_entity_id)
  WHERE directory_entity_id IS NOT NULL;

ALTER TABLE public.supplier_ad_company_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.supplier_ad_company_links FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.supplier_ad_company_links TO authenticated;

DROP POLICY IF EXISTS supplier_ad_company_links_admin_read
  ON public.supplier_ad_company_links;
CREATE POLICY supplier_ad_company_links_admin_read
  ON public.supplier_ad_company_links
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL AND private.layan_is_admin());

COMMENT ON TABLE public.supplier_ad_company_links IS
  'Private admin-only relationship from a sponsored ad to one existing company profile or published directory entity. Not included in public ad views.';

-- The existing admin action queue already handles added-admin actions that need owner approval.
ALTER TABLE private.layan_admin_requests
  DROP CONSTRAINT IF EXISTS layan_admin_requests_action_check;
ALTER TABLE private.layan_admin_requests
  ADD CONSTRAINT layan_admin_requests_action_check
  CHECK (action IN (
    'delete_user','suspend_user','unsuspend_user','delete_offer','delete_service',
    'delete_company','delete_supplier_ad','delete_sponsor','change',
    'set_supplier_ad_company_link'
  ));

-- The owner-approval queue normally stores short identifiers (max 80 chars).
-- This action stores a compact JSON object containing UUIDs, so give only this
-- action a larger bounded key while preserving the original limit for all
-- existing action types.
ALTER TABLE private.layan_admin_requests
  DROP CONSTRAINT IF EXISTS layan_admin_requests_target_check;
ALTER TABLE private.layan_admin_requests
  ADD CONSTRAINT layan_admin_requests_target_check
  CHECK (
    char_length(target) <= CASE
      WHEN action = 'set_supplier_ad_company_link' THEN 512
      ELSE 80
    END
  );

CREATE OR REPLACE FUNCTION private.layan_admin_perform(p_action text, p_target text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payload jsonb;
  v_ad_id uuid;
  v_company_profile_id uuid;
  v_directory_entity_id uuid;
BEGIN
  IF p_action = 'delete_user' THEN
    DELETE FROM auth.users WHERE id = p_target::uuid;
  ELSIF p_action = 'suspend_user' THEN
    UPDATE auth.users SET banned_until = now() + interval '100 years' WHERE id = p_target::uuid;
  ELSIF p_action = 'unsuspend_user' THEN
    UPDATE auth.users SET banned_until = NULL WHERE id = p_target::uuid;
  ELSIF p_action = 'delete_offer' THEN
    DELETE FROM public.property_offers WHERE id = p_target::bigint;
  ELSIF p_action = 'delete_service' THEN
    DELETE FROM public.marketplace_listings WHERE id = p_target::uuid;
  ELSIF p_action = 'delete_company' THEN
    DELETE FROM public.company_profiles WHERE id = p_target::uuid;
  ELSIF p_action = 'delete_supplier_ad' THEN
    DELETE FROM public.supplier_ads WHERE id = p_target::uuid;
  ELSIF p_action = 'delete_sponsor' THEN
    DELETE FROM public.platform_sponsors WHERE id = p_target::uuid;
  ELSIF p_action = 'set_supplier_ad_company_link' THEN
    BEGIN
      v_payload := p_target::jsonb;
      v_ad_id := NULLIF(v_payload ->> 'supplier_ad_id', '')::uuid;
      v_company_profile_id := NULLIF(v_payload ->> 'company_profile_id', '')::uuid;
      v_directory_entity_id := NULLIF(v_payload ->> 'directory_entity_id', '')::uuid;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'بيانات ربط الإعلان بملف الشركة غير صحيحة'
        USING ERRCODE = '22023';
    END;

    IF v_ad_id IS NULL OR num_nonnulls(v_company_profile_id, v_directory_entity_id) > 1 THEN
      RAISE EXCEPTION 'يجب اختيار إعلان وملف شركة واحد فقط'
        USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.supplier_ads WHERE id = v_ad_id) THEN
      RAISE EXCEPTION 'الإعلان الممول غير موجود'
        USING ERRCODE = 'P0002';
    END IF;
    IF v_company_profile_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.company_profiles
      WHERE id = v_company_profile_id AND status = 'active'
    ) THEN
      RAISE EXCEPTION 'ملف الشركة غير نشط أو غير موجود'
        USING ERRCODE = '22023';
    END IF;
    IF v_directory_entity_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.directory_entities
      WHERE id = v_directory_entity_id
        AND public_visible IS TRUE
        AND verification_status = 'published'
    ) THEN
      RAISE EXCEPTION 'ملف الدليل غير منشور أو غير موجود'
        USING ERRCODE = '22023';
    END IF;

    IF v_company_profile_id IS NULL AND v_directory_entity_id IS NULL THEN
      DELETE FROM public.supplier_ad_company_links
      WHERE supplier_ad_id = v_ad_id;
    ELSE
      INSERT INTO public.supplier_ad_company_links (
        supplier_ad_id, company_profile_id, directory_entity_id, updated_at
      )
      VALUES (
        v_ad_id, v_company_profile_id, v_directory_entity_id, now()
      )
      ON CONFLICT (supplier_ad_id) DO UPDATE SET
        company_profile_id = EXCLUDED.company_profile_id,
        directory_entity_id = EXCLUDED.directory_entity_id,
        updated_at = now();
    END IF;
  ELSE
    RAISE EXCEPTION 'إجراء غير معروف' USING ERRCODE = '22023';
  END IF;
  IF NOT FOUND AND p_action <> 'set_supplier_ad_company_link' THEN
    RAISE EXCEPTION 'العنصر غير موجود أو حُذف بالفعل' USING ERRCODE = 'P0002';
  END IF;
END
$function$;
REVOKE ALL ON FUNCTION private.layan_admin_perform(text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.layan_admin_companies_for_sponsored_ads()
RETURNS TABLE (
  id uuid,
  source_type text,
  company_name text,
  category text,
  description text,
  contact_phone text,
  website_url text,
  image_url text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'غير مصرح: يلزم حساب إدارة معتمد'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    companies.id,
    companies.source_type,
    companies.company_name,
    companies.category,
    companies.description,
    companies.contact_phone,
    companies.website_url,
    companies.image_url
  FROM (
    SELECT
      cp.id,
      'company_profile'::text AS source_type,
      cp.company_name,
      cp.category,
      left(cp.description, 500) AS description,
      cp.phone AS contact_phone,
      cp.website AS website_url,
      cp.logo_url AS image_url
    FROM public.company_profiles AS cp
    WHERE cp.status = 'active'

    UNION ALL

    SELECT
      de.id,
      'directory_entity'::text AS source_type,
      COALESCE(NULLIF(btrim(de.name_ar), ''), NULLIF(btrim(de.name_en), '')) AS company_name,
      CASE de.service_category
        WHEN 'real_estate_development' THEN 'مطور عقاري / مشروع'
        WHEN 'real_estate_marketing' THEN 'الاستشارات والخدمات العقارية'
        WHEN 'real_estate_brokerage' THEN 'الاستشارات والخدمات العقارية'
        WHEN 'real_estate_sales' THEN 'الاستشارات والخدمات العقارية'
        WHEN 'contracting' THEN 'مقاولات'
        WHEN 'contractor' THEN 'مقاولات'
        WHEN 'building_materials' THEN 'مواد بناء'
        WHEN 'finishing' THEN 'تشطيبات'
        WHEN 'interior_design' THEN 'مهندسو الديكور والتصميم الداخلي'
        ELSE 'أخرى'
      END AS category,
      left(COALESCE(de.description, ''), 500) AS description,
      de.public_phone AS contact_phone,
      de.website_url,
      de.public_logo_url AS image_url
    FROM public.directory_entities AS de
    WHERE de.public_visible IS TRUE
      AND de.verification_status = 'published'
      AND de.entity_type IN ('developer','brokerage','marketing','contractor','sales_office','consultant','other')
  ) AS companies
  WHERE NULLIF(btrim(companies.company_name), '') IS NOT NULL
  ORDER BY companies.company_name
  LIMIT 1000;
END;
$function$;

REVOKE ALL ON FUNCTION public.layan_admin_companies_for_sponsored_ads() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_admin_companies_for_sponsored_ads() TO authenticated;

CREATE OR REPLACE FUNCTION public.layan_admin_set_supplier_ad_company_link(
  p_supplier_ad_id uuid,
  p_company_profile_id uuid DEFAULT NULL,
  p_directory_entity_id uuid DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_label text;
  v_result text;
  v_company_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'غير مصرح: يلزم حساب إدارة معتمد'
      USING ERRCODE = '42501';
  END IF;
  IF p_supplier_ad_id IS NULL
     OR num_nonnulls(p_company_profile_id, p_directory_entity_id) > 1 THEN
    RAISE EXCEPTION 'اختيار الإعلان أو ملف الشركة غير صحيح'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.supplier_ads WHERE id = p_supplier_ad_id) THEN
    RAISE EXCEPTION 'الإعلان الممول غير موجود'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_company_profile_id IS NOT NULL THEN
    SELECT cp.company_name INTO v_company_name
    FROM public.company_profiles AS cp
    WHERE cp.id = p_company_profile_id AND cp.status = 'active';
    IF v_company_name IS NULL THEN
      RAISE EXCEPTION 'ملف الشركة غير نشط أو غير موجود'
        USING ERRCODE = '22023';
    END IF;
  ELSIF p_directory_entity_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(btrim(de.name_ar), ''), de.name_en)
      INTO v_company_name
    FROM public.directory_entities AS de
    WHERE de.id = p_directory_entity_id
      AND de.public_visible IS TRUE
      AND de.verification_status = 'published';
    IF v_company_name IS NULL THEN
      RAISE EXCEPTION 'ملف الدليل غير منشور أو غير موجود'
        USING ERRCODE = '22023';
    END IF;
  ELSE
    v_company_name := 'إعلان مستقل';
  END IF;

  v_label := 'ربط الإعلان الممول «' || COALESCE(v_company_name, 'إعلان مستقل') || '» بملف موجود';
  v_result := private.layan_admin_act(
    'set_supplier_ad_company_link',
    jsonb_build_object(
      'supplier_ad_id', p_supplier_ad_id,
      'company_profile_id', p_company_profile_id,
      'directory_entity_id', p_directory_entity_id
    )::text,
    v_label
  );
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.layan_admin_set_supplier_ad_company_link(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_set_supplier_ad_company_link(uuid, uuid, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
