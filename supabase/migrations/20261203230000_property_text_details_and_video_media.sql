-- ASYUT AQAR: descriptive property details and moderated MP4 video links.
-- Additive only: existing numeric values and published offers remain unchanged.

ALTER TABLE public.property_offers
  ADD COLUMN IF NOT EXISTS area_details text,
  ADD COLUMN IF NOT EXISTS bedrooms_details text,
  ADD COLUMN IF NOT EXISTS price_details text,
  ADD COLUMN IF NOT EXISTS video_url text,
  ADD COLUMN IF NOT EXISTS video_staging_path text;

ALTER TABLE public.property_offers
  DROP CONSTRAINT IF EXISTS property_offers_area_details_length_check,
  DROP CONSTRAINT IF EXISTS property_offers_bedrooms_details_length_check,
  DROP CONSTRAINT IF EXISTS property_offers_price_details_length_check,
  DROP CONSTRAINT IF EXISTS property_offers_video_url_check,
  DROP CONSTRAINT IF EXISTS property_offers_video_staging_path_check;

ALTER TABLE public.property_offers
  ADD CONSTRAINT property_offers_area_details_length_check
    CHECK (area_details IS NULL OR char_length(area_details) <= 240),
  ADD CONSTRAINT property_offers_bedrooms_details_length_check
    CHECK (bedrooms_details IS NULL OR char_length(bedrooms_details) <= 240),
  ADD CONSTRAINT property_offers_price_details_length_check
    CHECK (price_details IS NULL OR char_length(price_details) <= 240),
  ADD CONSTRAINT property_offers_video_staging_path_check CHECK (
    video_staging_path IS NULL OR (owner_id IS NOT NULL
      AND video_staging_path ~ ('^owner-pending/' || owner_id::text || '/videos/[0-9a-f-]{36}\\.mp4$'))
  ),
  ADD CONSTRAINT property_offers_video_url_check CHECK (
    video_url IS NULL
    OR video_url ~ '^https://(www\.)?youtube\.com/(watch\?v=|shorts/|embed/)[A-Za-z0-9_-]{11}([&?][A-Za-z0-9_=%-]+)*$'
    OR video_url ~ '^https://youtu\.be/[A-Za-z0-9_-]{11}([?][A-Za-z0-9_=%-]+)*$'
    OR video_url ~ '^https://www\.youtube-nocookie\.com/embed/[A-Za-z0-9_-]{11}([?][A-Za-z0-9_=%-]+)*$'
    OR (
      owner_id IS NOT NULL
      AND video_url ~ (
        '^https://ebyhwqkmhxbgocngpqfe\.supabase\.co/storage/v1/object/public/layan_property_videos/offers/'
        || owner_id::text || '/videos/[0-9a-f-]{36}\.mp4$'
      )
    )
    OR (
      video_url ~ '^https://ebyhwqkmhxbgocngpqfe\.supabase\.co/storage/v1/object/public/layan_property_videos/offers/guest/[0-9a-f-]{36}/[0-9a-f-]{36}\.mp4$'
    )
  );

-- Keep numeric columns numeric for search/filtering; details remain optional text.
CREATE OR REPLACE FUNCTION private.layan_offer_editable_fields()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $function$
  SELECT ARRAY[
    'title','governorate','city','area','property_type','listing_purpose',
    'bedrooms','bedrooms_details','bathrooms','area_m2','area_details','land_area_m2',
    'building_floors','building_units_count','building_available_units_count',
    'price_on_request','rental_period','rental_furnishing','rental_security_deposit','rental_minimum_months',
    'land_ownership_authority','land_permit_details','land_utilities','land_zoning',
    'total_price','price_details','down_payment','paid_amount','remaining_amount','remaining_installments',
    'monthly_installment','assignment_fee','assignment_fee_percentage','transfer_fee',
    'discount_amount','discount_percent','description','image_urls','video_url','video_staging_path','developer_name',
    'project_name','contact_name','contact_phone','latitude','longitude'
  ]
$function$;

REVOKE ALL ON FUNCTION private.layan_offer_editable_fields() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.layan_clean_offer_changes(p_old public.property_offers, p_changes jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE
  v jsonb := '{}'::jsonb;
  k text;
  url text;
  stage_path text;
  imgs jsonb := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(p_changes) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'بيانات التعديل غير صالحة' USING ERRCODE = '22023';
  END IF;

  FOR k IN SELECT jsonb_object_keys(p_changes) LOOP
    IF k = ANY (ARRAY[
      'down_payment','assignment_fee','assignment_fee_percentage',
      'transfer_fee','discount_amount','discount_percent'
    ]) AND jsonb_typeof(p_changes -> k) = 'null' THEN
      CONTINUE;
    END IF;
    IF k = ANY (private.layan_offer_editable_fields()) THEN
      v := v || jsonb_build_object(k, p_changes -> k);
    END IF;
  END LOOP;

  IF v ? 'image_urls' THEN
    IF jsonb_typeof(v -> 'image_urls') <> 'array' OR jsonb_array_length(v -> 'image_urls') > 10 THEN
      RAISE EXCEPTION 'الصور: 10 صور كحد أقصى' USING ERRCODE = '22023';
    END IF;
    FOR url IN SELECT jsonb_array_elements_text(v -> 'image_urls') LOOP
      IF (
          starts_with(url, 'https://ebyhwqkmhxbgocngpqfe.supabase.co/storage/v1/object/public/layan_real_estat/offers/' || p_old.owner_id::text || '/')
          AND position('..' in url) = 0 AND url !~ '[\s\"''<>]'
        )
        OR (p_old.image_urls IS NOT NULL AND p_old.image_urls ? url) THEN
        imgs := imgs || to_jsonb(url);
      ELSE
        RAISE EXCEPTION 'صورة غير مسموح بها في التعديل' USING ERRCODE = '22023';
      END IF;
    END LOOP;
    v := jsonb_set(v, '{image_urls}', imgs);
  END IF;

  IF v ? 'video_url' THEN
    url := nullif(btrim(v ->> 'video_url'), '');
    IF url IS NOT NULL
       AND url !~ '^https://(www\.)?youtube\.com/(watch\?v=|shorts/|embed/)[A-Za-z0-9_-]{11}([&?][A-Za-z0-9_=%-]+)*$'
       AND url !~ '^https://youtu\.be/[A-Za-z0-9_-]{11}([?][A-Za-z0-9_=%-]+)*$'
       AND url !~ '^https://www\.youtube-nocookie\.com/embed/[A-Za-z0-9_-]{11}([?][A-Za-z0-9_=%-]+)*$'
       AND url !~ (
         '^https://ebyhwqkmhxbgocngpqfe\.supabase\.co/storage/v1/object/public/layan_property_videos/offers/'
         || p_old.owner_id::text || '/videos/[0-9a-f-]{36}\.mp4$'
       )
       AND url IS DISTINCT FROM p_old.video_url THEN
      RAISE EXCEPTION 'رابط الفيديو يجب أن يكون يوتيوب أو فيديو MP4 مرفوعًا من حسابك' USING ERRCODE = '22023';
    END IF;
    v := jsonb_set(v, '{video_url}', CASE WHEN url IS NULL THEN 'null'::jsonb ELSE to_jsonb(url) END, true);
  END IF;

  IF v ? 'video_staging_path' THEN
    stage_path := nullif(btrim(v ->> 'video_staging_path'), '');
    IF stage_path IS NOT NULL AND (
      p_old.owner_id IS NULL
      OR stage_path !~ ('^owner-pending/' || p_old.owner_id::text || '/videos/[0-9a-f-]{36}\\.mp4$')
    ) THEN
      RAISE EXCEPTION 'ملف الفيديو المؤقت لا يخص حسابك' USING ERRCODE = '22023';
    END IF;
    v := jsonb_set(v, '{video_staging_path}', CASE WHEN stage_path IS NULL THEN 'null'::jsonb ELSE to_jsonb(stage_path) END, true);
  END IF;

  IF v ? 'title' AND char_length(trim(v ->> 'title')) < 3 THEN
    RAISE EXCEPTION 'العنوان قصير جدًا' USING ERRCODE = '22023';
  END IF;
  IF v ? 'listing_purpose' AND (v ->> 'listing_purpose') NOT IN ('بيع','إيجار','تنازل') THEN
    RAISE EXCEPTION 'نوع المعاملة غير صالح' USING ERRCODE = '22023';
  END IF;
  RETURN v;
END
$function$;

REVOKE ALL ON FUNCTION private.layan_clean_offer_changes(public.property_offers, jsonb)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.layan_apply_offer_changes(p_id bigint, p_changes jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE r public.property_offers;
BEGIN
  SELECT * INTO r
  FROM jsonb_populate_record(
    (SELECT o FROM public.property_offers o WHERE o.id = p_id),
    p_changes
  );

  UPDATE public.property_offers o SET
    title = r.title,
    governorate = r.governorate,
    city = r.city,
    area = r.area,
    property_type = r.property_type,
    listing_purpose = r.listing_purpose,
    bedrooms = r.bedrooms,
    bedrooms_details = r.bedrooms_details,
    bathrooms = r.bathrooms,
    area_m2 = r.area_m2,
    area_details = r.area_details,
    land_area_m2 = r.land_area_m2,
    building_floors = r.building_floors,
    building_units_count = r.building_units_count,
    building_available_units_count = r.building_available_units_count,
    land_ownership_authority = r.land_ownership_authority,
    land_permit_details = r.land_permit_details,
    land_utilities = r.land_utilities,
    land_zoning = r.land_zoning,
    total_price = r.total_price,
    price_details = r.price_details,
    video_url = r.video_url,
    video_staging_path = r.video_staging_path,
    price_on_request = r.price_on_request,
    down_payment = r.down_payment,
    paid_amount = r.paid_amount,
    remaining_amount = r.remaining_amount,
    remaining_installments = r.remaining_installments,
    monthly_installment = r.monthly_installment,
    assignment_fee = r.assignment_fee,
    assignment_fee_percentage = r.assignment_fee_percentage,
    transfer_fee = r.transfer_fee,
    discount_amount = r.discount_amount,
    discount_percent = r.discount_percent,
    description = r.description,
    image_urls = r.image_urls,
    developer_name = r.developer_name,
    project_name = r.project_name,
    contact_name = r.contact_name,
    contact_phone = r.contact_phone,
    latitude = r.latitude,
    longitude = r.longitude,
    rental_period = r.rental_period,
    rental_furnishing = r.rental_furnishing,
    rental_security_deposit = r.rental_security_deposit,
    rental_minimum_months = r.rental_minimum_months,
    updated_at = now()
  WHERE o.id = p_id;
END
$function$;

REVOKE ALL ON FUNCTION private.layan_apply_offer_changes(bigint, jsonb)
  FROM PUBLIC, anon, authenticated;

-- Guest intake keeps these values in its private JSON payload until owner approval.
-- This trigger copies only the public descriptive fields after publication.
CREATE OR REPLACE FUNCTION private.layan_copy_guest_property_text_details()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.published_offer_id IS NOT NULL THEN
    UPDATE public.property_offers
    SET
      area_details = nullif(NEW.payload->>'area_details', ''),
      bedrooms_details = nullif(NEW.payload->>'bedrooms_details', ''),
      price_details = nullif(NEW.payload->>'price_details', ''),
      video_url = nullif(NEW.payload->>'video_url', '')
    WHERE id = NEW.published_offer_id;
  END IF;
  RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION private.layan_copy_guest_property_text_details()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guest_property_copy_text_details_to_offer
  ON private.guest_property_submissions;

CREATE TRIGGER guest_property_copy_text_details_to_offer
AFTER UPDATE OF published_offer_id ON private.guest_property_submissions
FOR EACH ROW
WHEN (
  NEW.published_offer_id IS NOT NULL
  AND NEW.published_offer_id IS DISTINCT FROM OLD.published_offer_id
)
EXECUTE FUNCTION private.layan_copy_guest_property_text_details();

NOTIFY pgrst, 'reload schema';


-- Promote a private owner MP4 only at the same transaction that completes moderation.
CREATE OR REPLACE FUNCTION public.layan_admin_review_owner_video(
  p_kind text, p_id bigint, p_staging_path text, p_public_url text,
  p_decision text, p_notes text DEFAULT NULL
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE o public.property_offers; v jsonb; expected_public_prefix text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_owner() THEN
    RAISE EXCEPTION 'اعتماد فيديوهات العقارات متاح لمالك المنصة فقط' USING ERRCODE = '42501';
  END IF;
  IF p_kind NOT IN ('new','edit') OR p_decision NOT IN ('approve','reject') THEN
    RAISE EXCEPTION 'طلب مراجعة غير صالح' USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'reject' AND char_length(trim(coalesce(p_notes,''))) < 3 THEN
    RAISE EXCEPTION 'اكتب سببًا واضحًا للرفض' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO o FROM public.property_offers WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR o.owner_id IS NULL THEN RAISE EXCEPTION 'الإعلان غير موجود' USING ERRCODE = 'P0002'; END IF;

  IF p_kind = 'new' THEN
    IF o.status <> 'pending' OR o.verification_status NOT IN ('pending','under_review')
       OR o.video_staging_path IS DISTINCT FROM p_staging_path
       OR p_staging_path !~ ('^owner-pending/' || o.owner_id::text || '/videos/[0-9a-f-]{36}\\.mp4$') THEN
      RAISE EXCEPTION 'الفيديو لم يعد مرتبطًا بإعلان ينتظر المراجعة' USING ERRCODE = 'P0002';
    END IF;
    IF p_decision = 'approve' THEN
      expected_public_prefix := '^https://ebyhwqkmhxbgocngpqfe\\.supabase\\.co/storage/v1/object/public/layan_property_videos/offers/' || o.owner_id::text || '/videos/';
      IF p_public_url IS NULL OR p_public_url !~ (expected_public_prefix || '[0-9a-f-]{36}\\.mp4$') THEN
        RAISE EXCEPTION 'رابط الفيديو المنشور غير صالح' USING ERRCODE = '22023';
      END IF;
      UPDATE public.property_offers SET video_url = p_public_url, video_staging_path = NULL WHERE id = p_id;
      PERFORM private.layan_admin_review_property_offer(p_id, 'approve', NULL);
    ELSE
      UPDATE public.property_offers SET video_staging_path = NULL WHERE id = p_id;
      PERFORM private.layan_admin_review_property_offer(p_id, 'reject', p_notes);
    END IF;
    RETURN p_decision || 'd';
  END IF;

  IF o.update_status IS DISTINCT FROM 'pending' OR jsonb_typeof(o.pending_update) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'لا يوجد تعديل معلّق' USING ERRCODE = 'P0002';
  END IF;
  v := o.pending_update;
  IF v ->> 'video_staging_path' IS DISTINCT FROM p_staging_path
     OR p_staging_path !~ ('^owner-pending/' || o.owner_id::text || '/videos/[0-9a-f-]{36}\\.mp4$') THEN
    RAISE EXCEPTION 'الفيديو لم يعد مرتبطًا بالتعديل المعلّق' USING ERRCODE = 'P0002';
  END IF;

  IF p_decision = 'approve' THEN
    expected_public_prefix := '^https://ebyhwqkmhxbgocngpqfe\\.supabase\\.co/storage/v1/object/public/layan_property_videos/offers/' || o.owner_id::text || '/videos/';
    IF p_public_url IS NULL OR p_public_url !~ (expected_public_prefix || '[0-9a-f-]{36}\\.mp4$') THEN
      RAISE EXCEPTION 'رابط الفيديو المنشور غير صالح' USING ERRCODE = '22023';
    END IF;
    v := jsonb_set(v, '{video_url}', to_jsonb(p_public_url), true) - 'video_staging_path';
    PERFORM private.layan_apply_offer_changes(p_id, v);
    UPDATE public.property_offers
    SET pending_update = NULL, update_status = NULL, update_notes = NULL, update_requested_at = NULL
    WHERE id = p_id;
  ELSE
    UPDATE public.property_offers
    SET pending_update = pending_update - 'video_staging_path',
        update_status = 'rejected', update_notes = left(trim(p_notes), 500)
    WHERE id = p_id;
  END IF;
  RETURN p_decision || 'd';
END
$function$;

REVOKE ALL ON FUNCTION public.layan_admin_review_owner_video(text,bigint,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_review_owner_video(text,bigint,text,text,text,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
