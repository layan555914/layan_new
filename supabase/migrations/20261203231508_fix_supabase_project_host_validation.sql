-- Correct project-host validation for Supabase test and production projects.
-- Additive correction only: no rows or storage objects are changed.
ALTER TABLE public.property_offers
  DROP CONSTRAINT IF EXISTS property_offers_area_details_length_check,
  DROP CONSTRAINT IF EXISTS property_offers_bedrooms_details_length_check,
  DROP CONSTRAINT IF EXISTS property_offers_price_details_length_check,
  DROP CONSTRAINT IF EXISTS property_offers_video_url_check;

ALTER TABLE public.property_offers
  ADD CONSTRAINT property_offers_area_details_length_check
    CHECK (area_details IS NULL OR char_length(area_details) <= 240),
  ADD CONSTRAINT property_offers_bedrooms_details_length_check
    CHECK (bedrooms_details IS NULL OR char_length(bedrooms_details) <= 240),
  ADD CONSTRAINT property_offers_price_details_length_check
    CHECK (price_details IS NULL OR char_length(price_details) <= 240),
  ADD CONSTRAINT property_offers_video_url_check CHECK (
    video_url IS NULL
    OR video_url ~ '^https://(www\.)?youtube\.com/(watch\?v=|shorts/|embed/)[A-Za-z0-9_-]{11}([&?][A-Za-z0-9_=%-]+)*$'
    OR video_url ~ '^https://youtu\.be/[A-Za-z0-9_-]{11}([?][A-Za-z0-9_=%-]+)*$'
    OR video_url ~ '^https://www\.youtube-nocookie\.com/embed/[A-Za-z0-9_-]{11}([?][A-Za-z0-9_=%-]+)*$'
    OR (
      owner_id IS NOT NULL
      AND video_url ~ (
        '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/layan_property_videos/offers/'
        || owner_id::text || '/videos/[0-9a-f-]{36}\.mp4$'
      )
    )
    OR (
      owner_id IS NULL
      AND video_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/layan_property_videos/offers/guest/[0-9a-f-]{36}/[0-9a-f-]{36}\.mp4$'
    )
  );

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
          url ~ ('^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/layan_real_estat/offers/' || p_old.owner_id::text || '/')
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
         '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/layan_property_videos/offers/'
         || p_old.owner_id::text || '/videos/[0-9a-f-]{36}\.mp4$'
       ) THEN
      RAISE EXCEPTION 'رابط الفيديو يجب أن يكون يوتيوب أو فيديو MP4 مرفوعًا من حسابك' USING ERRCODE = '22023';
    END IF;
    v := jsonb_set(v, '{video_url}', CASE WHEN url IS NULL THEN 'null'::jsonb ELSE to_jsonb(url) END, true);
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
