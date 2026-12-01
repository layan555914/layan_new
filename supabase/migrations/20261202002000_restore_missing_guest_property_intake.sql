-- Restore guest property submissions on projects where the historic guest-intake
-- migration was not present in the remote migration ledger. Idempotent on projects
-- where the complete original schema is already installed.
CREATE TABLE IF NOT EXISTS private.guest_property_submissions (
  id uuid PRIMARY KEY,
  payload jsonb NOT NULL,
  image_paths text[] NOT NULL DEFAULT '{}',
  document_paths text[] NOT NULL DEFAULT '{}',
  contact_name text NOT NULL,
  contact_phone text NOT NULL,
  contact_consent boolean NOT NULL DEFAULT false,
  fingerprint_hash text NOT NULL CHECK (fingerprint_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  review_note text,
  published_offer_id bigint REFERENCES public.property_offers(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS guest_property_submissions_pending
  ON private.guest_property_submissions (created_at DESC) WHERE status='pending';
REVOKE ALL ON private.guest_property_submissions FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE private.guest_property_submissions ENABLE ROW LEVEL SECURITY;

INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('asyut-guest-intake','asyut-guest-intake',false,15728640,
        ARRAY['image/jpeg','application/pdf','image/png']::text[])
ON CONFLICT (id) DO UPDATE SET
  name=EXCLUDED.name, public=false, file_size_limit=EXCLUDED.file_size_limit,
  allowed_mime_types=EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.layan_guest_submit_property(
  p_id uuid, p_payload jsonb, p_image_paths text[], p_document_paths text[], p_fingerprint_hash text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_name text; v_phone text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Guest submissions must pass through the intake service' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_payload) <> 'object'
     OR length(trim(COALESCE(p_payload->>'title',''))) < 5
     OR length(trim(COALESCE(p_payload->>'title',''))) > 180
     OR p_payload->>'listing_purpose' NOT IN ('بيع','إيجار','تنازل')
     OR length(trim(COALESCE(p_payload->>'property_type',''))) < 2
     OR length(trim(COALESCE(p_payload->>'city',''))) < 2
     OR length(trim(COALESCE(p_payload->>'area',''))) < 2
     OR length(trim(COALESCE(p_payload->>'contact_name',''))) < 2
     OR length(trim(COALESCE(p_payload->>'contact_name',''))) > 120
     OR COALESCE(p_payload->>'contact_phone','') !~ '^[0-9+() -]{7,20}$'
     OR p_fingerprint_hash !~ '^[0-9a-f]{64}$'
     OR cardinality(COALESCE(p_image_paths,'{}')) > 8
     OR cardinality(COALESCE(p_document_paths,'{}')) > 5 THEN
    RAISE EXCEPTION 'بيانات الإعلان غير مكتملة أو غير صالحة' USING ERRCODE='22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(COALESCE(p_image_paths,'{}')) AS x(path)
    WHERE path !~ ('^pending/' || p_id::text || '/images/[0-9a-f-]{36}\.jpg$')
  ) OR EXISTS (
    SELECT 1 FROM unnest(COALESCE(p_document_paths,'{}')) AS x(path)
    WHERE path !~ ('^pending/' || p_id::text || '/documents/[0-9a-f-]{36}\.(pdf|jpg|png)$')
  ) THEN
    RAISE EXCEPTION 'مسارات الملفات المؤقتة غير صالحة' USING ERRCODE='22023';
  END IF;
  v_name := trim(p_payload->>'contact_name');
  v_phone := regexp_replace(p_payload->>'contact_phone','\s','','g');
  INSERT INTO private.guest_property_submissions(
    id,payload,image_paths,document_paths,contact_name,contact_phone,contact_consent,fingerprint_hash
  ) VALUES (
    p_id,
    p_payload - 'status' - 'owner_id' - 'company_ad_id' - 'is_featured' - 'featured_until',
    COALESCE(p_image_paths,'{}'), COALESCE(p_document_paths,'{}'),
    v_name,v_phone,COALESCE((p_payload->>'contact_consent')::boolean,false),p_fingerprint_hash
  ) ON CONFLICT (id) DO NOTHING;
  RETURN p_id;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_guest_submit_property(uuid,jsonb,text[],text[],text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_guest_submit_property(uuid,jsonb,text[],text[],text) TO service_role;

CREATE OR REPLACE FUNCTION public.layan_admin_list_guest_property_submissions(p_limit integer DEFAULT 100)
RETURNS TABLE(id uuid,payload jsonb,image_paths text[],document_paths text[],contact_name text,contact_phone text,contact_consent boolean,status text,created_at timestamptz,review_note text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'هذا الإجراء متاح لإدارة أسيوط عقار فقط' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT s.id,s.payload,s.image_paths,s.document_paths,s.contact_name,s.contact_phone,
    s.contact_consent,s.status,s.created_at,s.review_note
  FROM private.guest_property_submissions s
  WHERE s.status='pending' ORDER BY s.created_at DESC LIMIT greatest(1,least(p_limit,200));
END
$function$;
REVOKE ALL ON FUNCTION public.layan_admin_list_guest_property_submissions(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_list_guest_property_submissions(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.layan_guest_pending_property_ids()
RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';
  END IF;
  RETURN COALESCE((SELECT array_agg(id) FROM private.guest_property_submissions WHERE status='pending'),'{}'::uuid[]);
END
$function$;
REVOKE ALL ON FUNCTION public.layan_guest_pending_property_ids() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_guest_pending_property_ids() TO service_role;

CREATE OR REPLACE FUNCTION public.layan_guest_get_property_submission(p_id uuid)
RETURNS TABLE(id uuid,payload jsonb,image_paths text[],document_paths text[],contact_name text,contact_phone text,contact_consent boolean,status text,published_offer_id bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT s.id,s.payload,s.image_paths,s.document_paths,s.contact_name,s.contact_phone,s.contact_consent,s.status,s.published_offer_id
  FROM private.guest_property_submissions s WHERE s.id=p_id;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_guest_get_property_submission(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_guest_get_property_submission(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.layan_admin_publish_guest_property_submission(p_id uuid,p_image_urls text[])
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE s private.guest_property_submissions%ROWTYPE; v_offer_id bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_owner() THEN
    RAISE EXCEPTION 'نشر إعلانات الزوار متاح لمالك المنصة فقط' USING ERRCODE='42501';
  END IF;
  SELECT * INTO s FROM private.guest_property_submissions WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'طلب الزائر غير موجود' USING ERRCODE='P0002'; END IF;
  IF s.status='approved' AND s.published_offer_id IS NOT NULL THEN RETURN s.published_offer_id; END IF;
  IF s.status <> 'pending' THEN RAISE EXCEPTION 'طلب الزائر تمت مراجعته بالفعل' USING ERRCODE='P0002'; END IF;
  IF cardinality(COALESCE(p_image_urls,'{}')) > 8
     OR EXISTS (SELECT 1 FROM unnest(COALESCE(p_image_urls,'{}')) AS x(url)
                WHERE url !~ '^https://[^/]+/storage/v1/object/public/layan_real_estat/offers/guest/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$') THEN
    RAISE EXCEPTION 'روابط صور الإعلان غير صالحة' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.property_offers(
    title,listing_purpose,land_ownership_authority,land_permit_details,land_utilities,land_zoning,
    governorate,city,area,latitude,longitude,area_m2,bedrooms,bathrooms,monthly_installment,
    property_type,rental_period,rental_furnishing,rental_security_deposit,rental_minimum_months,
    description,price_on_request,total_price,down_payment,paid_amount,remaining_amount,remaining_installments,
    assignment_fee,assignment_fee_percentage,discount_amount,discount_percent,developer_name,project_name,
    document_urls,image_urls,contact_name,contact_phone,featured_requested,is_featured,promotion_status,
    status,verification_status,verified_at,verification_notes
  ) VALUES (
    s.payload->>'title',s.payload->>'listing_purpose',s.payload->>'land_ownership_authority',
    s.payload->>'land_permit_details',s.payload->>'land_utilities',s.payload->>'land_zoning',
    'أسيوط',s.payload->>'city',s.payload->>'area',
    NULLIF(s.payload->>'latitude','')::numeric,NULLIF(s.payload->>'longitude','')::numeric,
    NULLIF(s.payload->>'area_m2','')::numeric,NULLIF(s.payload->>'bedrooms','')::integer,
    NULLIF(s.payload->>'bathrooms','')::integer,NULLIF(s.payload->>'monthly_installment','')::numeric,
    s.payload->>'property_type',s.payload->>'rental_period',s.payload->>'rental_furnishing',
    NULLIF(s.payload->>'rental_security_deposit','')::numeric,NULLIF(s.payload->>'rental_minimum_months','')::integer,
    s.payload->>'description',COALESCE((s.payload->>'price_on_request')::boolean,false),
    CASE WHEN COALESCE((s.payload->>'price_on_request')::boolean,false) THEN NULL ELSE NULLIF(s.payload->>'total_price','')::numeric END,
    COALESCE(NULLIF(s.payload->>'down_payment','')::numeric,0),COALESCE(NULLIF(s.payload->>'paid_amount','')::numeric,0),
    COALESCE(NULLIF(s.payload->>'remaining_amount','')::numeric,0),NULLIF(s.payload->>'remaining_installments','')::numeric,
    COALESCE(NULLIF(s.payload->>'assignment_fee','')::numeric,0),COALESCE(NULLIF(s.payload->>'assignment_fee_percentage','')::numeric,0),
    COALESCE(NULLIF(s.payload->>'discount_amount','')::numeric,0),COALESCE(NULLIF(s.payload->>'discount_percent','')::numeric,0),
    s.payload->>'developer_name',s.payload->>'project_name','[]'::jsonb,to_jsonb(COALESCE(p_image_urls,'{}')),
    s.contact_name,CASE WHEN s.contact_consent THEN s.contact_phone ELSE NULL END,
    COALESCE((s.payload->>'featured_requested')::boolean,false),false,
    CASE WHEN COALESCE((s.payload->>'featured_requested')::boolean,false) THEN 'requested' ELSE 'none' END,
    'available','verified',now(),null
  ) RETURNING id INTO v_offer_id;
  UPDATE private.guest_property_submissions
     SET status='approved',reviewed_at=now(),reviewed_by=auth.uid(),published_offer_id=v_offer_id
   WHERE id=p_id;
  RETURN v_offer_id;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_admin_publish_guest_property_submission(uuid,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_publish_guest_property_submission(uuid,text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.layan_admin_reject_guest_property_submission(p_id uuid,p_note text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_owner() THEN
    RAISE EXCEPTION 'مراجعة طلبات الزوار متاحة لمالك المنصة فقط' USING ERRCODE='42501';
  END IF;
  UPDATE private.guest_property_submissions SET status='rejected',reviewed_at=now(),reviewed_by=auth.uid(),review_note=left(p_note,300)
   WHERE id=p_id AND status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'طلب الزائر غير موجود أو تمت مراجعته بالفعل' USING ERRCODE='P0002'; END IF;
  RETURN true;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_admin_reject_guest_property_submission(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_reject_guest_property_submission(uuid,text) TO authenticated;

notify pgrst, 'reload schema';
