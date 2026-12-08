-- Private, moderated guest intake for marketplace service listings.
-- Guests never write directly to marketplace_listings. Publication is performed
-- only by the owner after review, and guest listings do not invent an auth owner.

ALTER TABLE private.guest_submission_rate_events
  DROP CONSTRAINT IF EXISTS guest_submission_rate_events_submission_kind_check;
ALTER TABLE private.guest_submission_rate_events
  ADD CONSTRAINT guest_submission_rate_events_submission_kind_check
  CHECK (submission_kind IN ('property','buyer','upload','service','buyer_offer'));

ALTER TABLE public.marketplace_listings
  ALTER COLUMN owner_id DROP NOT NULL;
ALTER TABLE public.marketplace_listings
  ALTER COLUMN contact_phone DROP NOT NULL;

COMMENT ON COLUMN public.marketplace_listings.owner_id IS
  'Nullable only for guest-submitted service listings published by the platform owner after private moderation. Authenticated owner submissions continue to require auth.uid().';
COMMENT ON COLUMN public.marketplace_listings.contact_phone IS
  'May be NULL for a guest-submitted listing when the submitter did not consent to public display of contact details.';

CREATE TABLE IF NOT EXISTS private.guest_service_submissions (
  id uuid PRIMARY KEY,
  payload jsonb NOT NULL,
  image_paths text[] NOT NULL DEFAULT '{}',
  contact_name text NOT NULL,
  contact_phone text NOT NULL,
  whatsapp text,
  contact_public_consent boolean NOT NULL DEFAULT false,
  fingerprint_hash text NOT NULL CHECK (fingerprint_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  review_note text,
  published_listing_id uuid REFERENCES public.marketplace_listings(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS guest_service_submissions_pending
  ON private.guest_service_submissions (created_at DESC) WHERE status='pending';
REVOKE ALL ON private.guest_service_submissions FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE private.guest_service_submissions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.layan_guest_take_rate_slot(
  p_kind text, p_fingerprint_hash text, p_limit integer DEFAULT 5, p_window_minutes integer DEFAULT 60
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_count integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     OR p_kind NOT IN ('property','buyer','upload','service','buyer_offer')
     OR p_fingerprint_hash !~ '^[0-9a-f]{64}$'
     OR p_limit < 1 OR p_limit > 30
     OR p_window_minutes < 1 OR p_window_minutes > 1440 THEN
    RAISE EXCEPTION 'Invalid guest rate-limit request' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_kind || ':' || p_fingerprint_hash, 0));
  DELETE FROM private.guest_submission_rate_events
   WHERE created_at < now() - interval '2 days';
  SELECT count(*) INTO v_count
    FROM private.guest_submission_rate_events
   WHERE submission_kind=p_kind AND fingerprint_hash=p_fingerprint_hash
     AND created_at >= now() - make_interval(mins => p_window_minutes);
  IF v_count >= p_limit THEN RETURN false; END IF;
  INSERT INTO private.guest_submission_rate_events(submission_kind,fingerprint_hash)
  VALUES(p_kind,p_fingerprint_hash);
  RETURN true;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_guest_take_rate_slot(text,text,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_guest_take_rate_slot(text,text,integer,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.layan_guest_submit_service(
  p_id uuid, p_payload jsonb, p_image_paths text[], p_fingerprint_hash text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_name text;
  v_phone text;
  v_whatsapp text;
  v_inserted uuid;
  v_existing private.guest_service_submissions%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Guest service submissions must pass through the intake service' USING ERRCODE='42501';
  END IF;
  IF p_id IS NULL
     OR jsonb_typeof(p_payload) <> 'object'
     OR p_payload->>'category' NOT IN (
       'مواد البناء والتشطيب',
       'الأثاث والفرش وتجهيز الوحدات',
       'الصيانة وإدارة العقارات',
       'الاستشارات والخدمات العقارية',
       'مكاتب التصميم الهندسي',
       'مهندسو الديكور والتصميم الداخلي',
       'السيراميك والبورسلين والأدوات الصحية',
       'الإضاءة ووحدات الإنارة',
       'الستائر والمفروشات'
     )
     OR p_payload->>'listing_type' NOT IN ('خدمة','منتج أو توريد')
     OR length(trim(COALESCE(p_payload->>'title',''))) < 4
     OR length(trim(COALESCE(p_payload->>'title',''))) > 180
     OR length(trim(COALESCE(p_payload->>'description',''))) < 20
     OR length(trim(COALESCE(p_payload->>'description',''))) > 3000
     OR length(trim(COALESCE(p_payload->>'city',''))) < 2
     OR length(trim(COALESCE(p_payload->>'city',''))) > 100
     OR length(COALESCE(p_payload->>'area','')) > 120
     OR length(COALESCE(p_payload->>'property_type','')) > 100
     OR length(COALESCE(p_payload->>'price_period','')) > 30
     OR length(trim(COALESCE(p_payload->>'contact_name',''))) < 2
     OR length(trim(COALESCE(p_payload->>'contact_name',''))) > 120
     OR COALESCE(p_payload->>'contact_phone','') !~ '^[0-9+() -]{7,30}$'
     OR (COALESCE(p_payload->>'whatsapp','') <> '' AND p_payload->>'whatsapp' !~ '^[0-9+() -]{7,30}$')
     OR (COALESCE(p_payload->>'price','') <> '' AND
         (p_payload->>'price' !~ '^[0-9]+([.][0-9]+)?$' OR (p_payload->>'price')::numeric < 0))
     OR jsonb_typeof(COALESCE(p_payload->'details','{}'::jsonb)) <> 'object'
     OR p_fingerprint_hash !~ '^[0-9a-f]{64}$'
     OR cardinality(COALESCE(p_image_paths,'{}')) > 5 THEN
    RAISE EXCEPTION 'بيانات إعلان الخدمة غير مكتملة أو غير صالحة' USING ERRCODE='22023';
  END IF;
  IF (p_payload->>'latitude' IS NULL) <> (p_payload->>'longitude' IS NULL)
     OR (p_payload->>'latitude' IS NOT NULL AND
         ((p_payload->>'latitude') !~ '^-?[0-9]+([.][0-9]+)?$'
          OR (p_payload->>'latitude')::numeric NOT BETWEEN -90 AND 90))
     OR (p_payload->>'longitude' IS NOT NULL AND
         ((p_payload->>'longitude') !~ '^-?[0-9]+([.][0-9]+)?$'
          OR (p_payload->>'longitude')::numeric NOT BETWEEN -180 AND 180)) THEN
    RAISE EXCEPTION 'إحداثيات موقع الخدمة غير صالحة' USING ERRCODE='22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(COALESCE(p_image_paths,'{}')) AS x(path)
    WHERE path !~ ('^pending/' || p_id::text || '/images/[0-9a-f-]{36}\.jpg$')
  ) OR cardinality(COALESCE(p_image_paths,'{}')) <>
       (SELECT count(DISTINCT path) FROM unnest(COALESCE(p_image_paths,'{}')) AS x(path)) THEN
    RAISE EXCEPTION 'مسارات صور الخدمة غير صالحة' USING ERRCODE='22023';
  END IF;

  v_name := trim(p_payload->>'contact_name');
  v_phone := regexp_replace(p_payload->>'contact_phone','\s','','g');
  v_whatsapp := NULLIF(regexp_replace(COALESCE(p_payload->>'whatsapp',''),'\s','','g'),'');
  INSERT INTO private.guest_service_submissions(
    id,payload,image_paths,contact_name,contact_phone,whatsapp,
    contact_public_consent,fingerprint_hash
  ) VALUES (
    p_id,
    p_payload - 'owner_id' - 'status' - 'reviewed_at' - 'reviewed_by'
      - 'is_featured' - 'featured_until' - 'image_urls' - 'admin_notes',
    COALESCE(p_image_paths,'{}'),
    v_name,v_phone,v_whatsapp,
    COALESCE((p_payload->>'contact_public_consent')::boolean,false),
    p_fingerprint_hash
  )
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_inserted;

  IF v_inserted IS NULL THEN
    SELECT * INTO v_existing
      FROM private.guest_service_submissions
     WHERE id=p_id
     FOR UPDATE;
    IF FOUND
       AND v_existing.fingerprint_hash=p_fingerprint_hash
       AND v_existing.status IN ('pending','approved') THEN
      RETURN p_id;
    END IF;
    RAISE EXCEPTION 'تم استخدام رقم طلب الخدمة من قبل' USING ERRCODE='23505';
  END IF;
  RETURN v_inserted;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_guest_submit_service(uuid,jsonb,text[],text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_guest_submit_service(uuid,jsonb,text[],text) TO service_role;

CREATE OR REPLACE FUNCTION public.layan_admin_list_guest_service_submissions(p_limit integer DEFAULT 100)
RETURNS TABLE(
  id uuid,payload jsonb,image_paths text[],contact_name text,contact_phone text,
  whatsapp text,contact_public_consent boolean,status text,created_at timestamptz,review_note text
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'هذا الإجراء متاح لإدارة أسيوط عقار فقط' USING ERRCODE='42501';
  END IF;
  RETURN QUERY
    SELECT s.id,s.payload,s.image_paths,s.contact_name,s.contact_phone,s.whatsapp,
           s.contact_public_consent,s.status,s.created_at,s.review_note
      FROM private.guest_service_submissions s
     WHERE s.status='pending'
     ORDER BY s.created_at DESC
     LIMIT greatest(1,least(p_limit,200));
END
$function$;
REVOKE ALL ON FUNCTION public.layan_admin_list_guest_service_submissions(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_list_guest_service_submissions(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.layan_guest_get_service_submission(p_id uuid)
RETURNS TABLE(
  id uuid,payload jsonb,image_paths text[],contact_name text,contact_phone text,
  whatsapp text,contact_public_consent boolean,status text,published_listing_id uuid
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';
  END IF;
  RETURN QUERY
    SELECT s.id,s.payload,s.image_paths,s.contact_name,s.contact_phone,s.whatsapp,
           s.contact_public_consent,s.status,s.published_listing_id
      FROM private.guest_service_submissions s
     WHERE s.id=p_id;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_guest_get_service_submission(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_guest_get_service_submission(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.layan_guest_pending_service_ids()
RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';
  END IF;
  RETURN COALESCE(
    (SELECT array_agg(id) FROM private.guest_service_submissions WHERE status='pending'),
    '{}'::uuid[]
  );
END
$function$;
REVOKE ALL ON FUNCTION public.layan_guest_pending_service_ids() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_guest_pending_service_ids() TO service_role;

CREATE OR REPLACE FUNCTION public.layan_admin_publish_guest_service_submission(
  p_id uuid, p_image_urls text[]
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE s private.guest_service_submissions%ROWTYPE; v_listing_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_owner() THEN
    RAISE EXCEPTION 'نشر إعلانات الخدمات المرسلة من الزوار متاح لمالك المنصة فقط' USING ERRCODE='42501';
  END IF;
  SELECT * INTO s FROM private.guest_service_submissions WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'طلب الخدمة غير موجود' USING ERRCODE='P0002'; END IF;
  IF s.status='approved' AND s.published_listing_id IS NOT NULL THEN RETURN s.published_listing_id; END IF;
  IF s.status <> 'pending' THEN RAISE EXCEPTION 'طلب الخدمة تمت مراجعته بالفعل' USING ERRCODE='P0002'; END IF;
  IF cardinality(COALESCE(p_image_urls,'{}')) > 5
     OR EXISTS (
       SELECT 1 FROM unnest(COALESCE(p_image_urls,'{}')) AS x(url)
       WHERE url !~ (
         '^https://[^/]+/storage/v1/object/public/layan_real_estat/marketplace/guest/'
         || p_id::text || '/[0-9a-f-]{36}\.jpg$'
       )
     ) THEN
    RAISE EXCEPTION 'روابط صور الخدمة المنشورة غير صالحة' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.marketplace_listings(
    owner_id,category,listing_type,title,description,city,area,property_type,
    price,price_period,contact_phone,whatsapp,image_urls,details,status,
    reviewed_at,reviewed_by,is_featured,latitude,longitude
  ) VALUES (
    NULL,s.payload->>'category',s.payload->>'listing_type',
    s.payload->>'title',s.payload->>'description',s.payload->>'city',
    NULLIF(s.payload->>'area',''),NULLIF(s.payload->>'property_type',''),
    NULLIF(s.payload->>'price','')::numeric,NULLIF(s.payload->>'price_period',''),
    CASE WHEN s.contact_public_consent THEN s.contact_phone ELSE NULL END,
    CASE WHEN s.contact_public_consent THEN s.whatsapp ELSE NULL END,
    COALESCE(p_image_urls,'{}'),COALESCE(s.payload->'details','{}'::jsonb),
    'approved',now(),auth.uid(),false,
    NULLIF(s.payload->>'latitude','')::numeric,NULLIF(s.payload->>'longitude','')::numeric
  ) RETURNING id INTO v_listing_id;
  UPDATE private.guest_service_submissions
     SET status='approved',reviewed_at=now(),reviewed_by=auth.uid(),published_listing_id=v_listing_id
   WHERE id=p_id;
  RETURN v_listing_id;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_admin_publish_guest_service_submission(uuid,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_publish_guest_service_submission(uuid,text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.layan_admin_reject_guest_service_submission(p_id uuid,p_note text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_owner() THEN
    RAISE EXCEPTION 'مراجعة طلبات الخدمات المرسلة من الزوار متاحة لمالك المنصة فقط' USING ERRCODE='42501';
  END IF;
  UPDATE private.guest_service_submissions
     SET status='rejected',reviewed_at=now(),reviewed_by=auth.uid(),review_note=left(p_note,300)
   WHERE id=p_id AND status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'طلب الخدمة غير موجود أو تمت مراجعته بالفعل' USING ERRCODE='P0002'; END IF;
  RETURN true;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_admin_reject_guest_service_submission(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_reject_guest_service_submission(uuid,text) TO authenticated;

-- Make the newly-created intake and moderation RPCs visible to PostgREST immediately.
NOTIFY pgrst, 'reload schema';
