-- Preserve the existing NOT NULL down_payment when the owner form submits it as JSON null.
-- Keep the original sanitizer intact; the approval function already applies the sanitized JSON
-- over the existing row using jsonb_populate_record(base_row, changes).
CREATE OR REPLACE FUNCTION private.layan_clean_offer_changes(p_old public.property_offers, p_changes jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = '' AS $f$
DECLARE
  v jsonb := '{}'::jsonb; k text; url text; imgs jsonb := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(p_changes) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'بيانات التعديل غير صالحة' USING ERRCODE = '22023'; END IF;
  FOR k IN SELECT jsonb_object_keys(p_changes) LOOP
    -- Empty down-payment input means "keep the current value"; explicit zero is still accepted.
    IF k = 'down_payment' AND jsonb_typeof(p_changes -> k) = 'null' THEN CONTINUE; END IF;
    IF k = ANY (private.layan_offer_editable_fields()) THEN v := v || jsonb_build_object(k, p_changes -> k); END IF;
  END LOOP;
  IF v ? 'image_urls' THEN
    IF jsonb_typeof(v -> 'image_urls') <> 'array' OR jsonb_array_length(v -> 'image_urls') > 10 THEN RAISE EXCEPTION 'الصور: 10 صور كحد أقصى' USING ERRCODE = '22023'; END IF;
    FOR url IN SELECT jsonb_array_elements_text(v -> 'image_urls') LOOP
      IF (starts_with(url, 'https://ebyhwqkmhxbgocngpqfe.supabase.co/storage/v1/object/public/layan_real_estat/offers/' || p_old.owner_id::text || '/')
          AND position('..' in url) = 0 AND url !~ '[\\s"''<>]')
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
