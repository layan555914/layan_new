-- Preserve all existing NOT NULL financial values in property-offer edits.
-- Existing null values in queued edits are removed so an approval cannot fail on those columns.
CREATE OR REPLACE FUNCTION private.layan_clean_offer_changes(p_old public.property_offers, p_changes jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = '' AS $f$
DECLARE
  v jsonb := '{}'::jsonb; k text; url text; imgs jsonb := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(p_changes) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'بيانات التعديل غير صالحة' USING ERRCODE = '22023'; END IF;
  FOR k IN SELECT jsonb_object_keys(p_changes) LOOP
    -- Empty NOT NULL financial inputs mean keep the current value; explicit zero remains valid.
    IF k = ANY (ARRAY[
      'down_payment','assignment_fee','assignment_fee_percentage',
      'transfer_fee','discount_amount','discount_percent'
    ]) AND jsonb_typeof(p_changes -> k) = 'null' THEN
      CONTINUE;
    END IF;
    IF k = ANY (private.layan_offer_editable_fields()) THEN v := v || jsonb_build_object(k, p_changes -> k); END IF;
  END LOOP;
  IF v ? 'image_urls' THEN
    IF jsonb_typeof(v -> 'image_urls') <> 'array' OR jsonb_array_length(v -> 'image_urls') > 10 THEN RAISE EXCEPTION 'الصور: 10 صور كحد أقصى' USING ERRCODE = '22023'; END IF;
    FOR url IN SELECT jsonb_array_elements_text(v -> 'image_urls') LOOP
      IF (starts_with(url, 'https://ebyhwqkmhxbgocngpqfe.supabase.co/storage/v1/object/public/layan_real_estat/offers/' || p_old.owner_id::text || '/')
          AND position('..' in url) = 0 AND url !~ '[\s"''<>]')
         OR (p_old.image_urls IS NOT NULL AND p_old.image_urls ? url) THEN
        imgs := imgs || to_jsonb(url);
      ELSE
        RAISE EXCEPTION 'صورة غير مسموح بها في التعديل' USING ERRCODE = '22023';
      END IF;
    END LOOP;
    v := jsonb_set(v, '{image_urls}', imgs);
  END IF;
  IF v ? 'title' AND char_length(trim(v ->> 'title')) < 3 THEN RAISE EXCEPTION 'العنوان قصير جدًا' USING ERRCODE = '22023'; END IF;
  IF v ? 'listing_purpose' AND (v ->> 'listing_purpose') NOT IN ('بيع','إيجار','تنازل') THEN RAISE EXCEPTION 'نوع المعاملة غير صالح' USING ERRCODE = '22023'; END IF;
  RETURN v;
END $f$;
REVOKE ALL ON FUNCTION private.layan_clean_offer_changes(public.property_offers, jsonb) FROM PUBLIC, anon, authenticated;

UPDATE public.property_offers
SET pending_update = pending_update
  - 'down_payment'
  - 'assignment_fee'
  - 'assignment_fee_percentage'
  - 'transfer_fee'
  - 'discount_amount'
  - 'discount_percent'
WHERE update_status = 'pending'
  AND pending_update IS NOT NULL
  AND (
    jsonb_typeof(pending_update -> 'down_payment') = 'null'
    OR jsonb_typeof(pending_update -> 'assignment_fee') = 'null'
    OR jsonb_typeof(pending_update -> 'assignment_fee_percentage') = 'null'
    OR jsonb_typeof(pending_update -> 'transfer_fee') = 'null'
    OR jsonb_typeof(pending_update -> 'discount_amount') = 'null'
    OR jsonb_typeof(pending_update -> 'discount_percent') = 'null'
  );
