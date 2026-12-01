-- Preserve required payment values when an owner submits an empty optional field.
-- A JSON null in pending_update must not overwrite a NOT NULL financial column at admin approval.
CREATE OR REPLACE FUNCTION private.layan_clean_offer_changes(p_old public.property_offers, p_changes jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = '' AS $f$
DECLARE
  v jsonb := '{}'::jsonb; k text; url text; imgs jsonb := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(p_changes) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'بيانات التعديل غير صالحة' USING ERRCODE = '22023';
  END IF;

  FOR k IN SELECT jsonb_object_keys(p_changes) LOOP
    -- These columns are NOT NULL. An empty field means "leave the saved value",
    -- while an explicit numeric zero remains a valid requested change.
    IF k = ANY (ARRAY['down_payment','assignment_fee','assignment_fee_percentage','transfer_fee','discount_amount','discount_percent'])
       AND jsonb_typeof(p_changes -> k) = 'null' THEN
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

  IF v ? 'title' AND char_length(trim(v ->> 'title')) < 3 THEN
    RAISE EXCEPTION 'العنوان قصير جدًا' USING ERRCODE = '22023';
  END IF;
  IF v ? 'listing_purpose' AND (v ->> 'listing_purpose') NOT IN ('بيع','إيجار','تنازل') THEN
    RAISE EXCEPTION 'نوع المعاملة غير صالح' USING ERRCODE = '22023';
  END IF;
  RETURN v;
END $f$;

CREATE OR REPLACE FUNCTION private.layan_apply_offer_changes(p_id bigint, p_changes jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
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
    bathrooms = r.bathrooms,
    area_m2 = r.area_m2,
    land_area_m2 = r.land_area_m2,
    land_ownership_authority = r.land_ownership_authority,
    land_permit_details = r.land_permit_details,
    land_utilities = r.land_utilities,
    land_zoning = r.land_zoning,
    total_price = r.total_price,
    down_payment = COALESCE(r.down_payment, o.down_payment, 0),
    paid_amount = r.paid_amount,
    remaining_amount = r.remaining_amount,
    remaining_installments = r.remaining_installments,
    monthly_installment = r.monthly_installment,
    assignment_fee = COALESCE(r.assignment_fee, o.assignment_fee, 0),
    assignment_fee_percentage = COALESCE(r.assignment_fee_percentage, o.assignment_fee_percentage, 0),
    transfer_fee = COALESCE(r.transfer_fee, o.transfer_fee, 0),
    discount_amount = COALESCE(r.discount_amount, o.discount_amount, 0),
    discount_percent = COALESCE(r.discount_percent, o.discount_percent, 0),
    description = r.description,
    image_urls = r.image_urls,
    developer_name = r.developer_name,
    project_name = r.project_name,
    contact_name = r.contact_name,
    contact_phone = r.contact_phone,
    latitude = r.latitude,
    longitude = r.longitude,
    updated_at = now()
  WHERE o.id = p_id;
END $f$;

REVOKE ALL ON FUNCTION private.layan_clean_offer_changes(public.property_offers, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.layan_apply_offer_changes(bigint, jsonb) FROM PUBLIC, anon, authenticated;

-- Repair already queued edits that explicitly stored JSON null for required payment columns.
-- Removing those keys keeps the saved values and stops the admin review card showing a false blank change.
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
