-- Optional structured details for whole-building / tower listings.

-- Keep buyer-request type choices aligned with the new whole-building options.
-- Preserve the historical "عمارة سكنية" value for existing saved preferences.
ALTER TABLE public.buyer_preferences
  DROP CONSTRAINT IF EXISTS buyer_preferences_property_type_check;

ALTER TABLE public.buyer_preferences
  ADD CONSTRAINT buyer_preferences_property_type_check
  CHECK (property_type = ANY (ARRAY[
    'شقة'::text,
    'عمارة'::text,
    'برج'::text,
    'منزل'::text,
    'فيلا'::text,
    'أرض'::text,
    'أرض مباني'::text,
    'أرض زراعية'::text,
    'مزرعة'::text,
    'محل'::text,
    'مكتب إداري'::text,
    'عيادة طبية'::text,
    'مخزن'::text,
    'معرض'::text,
    'عمارة سكنية'::text,
    'عقار استثماري'::text,
    'جراج'::text,
    'مشروع عقاري'::text,
    'أي نوع'::text
  ]));

-- Existing listings remain unchanged; only the new building fields are additive.

ALTER TABLE public.property_offers
  ADD COLUMN IF NOT EXISTS building_floors integer,
  ADD COLUMN IF NOT EXISTS building_units_count integer,
  ADD COLUMN IF NOT EXISTS building_available_units_count integer;

ALTER TABLE public.property_offers
  DROP CONSTRAINT IF EXISTS property_offers_building_floors_check,
  DROP CONSTRAINT IF EXISTS property_offers_building_units_count_check,
  DROP CONSTRAINT IF EXISTS property_offers_building_available_units_count_check,
  DROP CONSTRAINT IF EXISTS property_offers_building_available_le_total_check,
  DROP CONSTRAINT IF EXISTS property_offers_building_details_type_check;

ALTER TABLE public.property_offers
  ADD CONSTRAINT property_offers_building_floors_check
    CHECK (building_floors IS NULL OR (building_floors >= 1 AND building_floors <= 200)),
  ADD CONSTRAINT property_offers_building_units_count_check
    CHECK (building_units_count IS NULL OR (building_units_count >= 1 AND building_units_count <= 10000)),
  ADD CONSTRAINT property_offers_building_available_units_count_check
    CHECK (building_available_units_count IS NULL OR (building_available_units_count >= 0 AND building_available_units_count <= 10000)),
  ADD CONSTRAINT property_offers_building_available_le_total_check
    CHECK (
      building_available_units_count IS NULL
      OR building_units_count IS NULL
      OR building_available_units_count <= building_units_count
    ),
  ADD CONSTRAINT property_offers_building_details_type_check
    CHECK (
      property_type IN ('عمارة','برج')
      OR (
        building_floors IS NULL
        AND building_units_count IS NULL
        AND building_available_units_count IS NULL
      )
    );

-- Keep the owner edit allowlist aligned with the new columns.
CREATE OR REPLACE FUNCTION private.layan_offer_editable_fields()
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = '' AS $f$
  SELECT ARRAY[
    'title','governorate','city','area','property_type','listing_purpose',
    'bedrooms','bathrooms','area_m2','land_area_m2',
    'building_floors','building_units_count','building_available_units_count',
    'price_on_request','rental_period','rental_furnishing','rental_security_deposit','rental_minimum_months',
    'land_ownership_authority','land_permit_details','land_utilities','land_zoning',
    'total_price','down_payment','paid_amount','remaining_amount','remaining_installments',
    'monthly_installment','assignment_fee','assignment_fee_percentage','transfer_fee',
    'discount_amount','discount_percent','description','image_urls','developer_name',
    'project_name','contact_name','contact_phone','latitude','longitude'
  ]
$f$;

REVOKE ALL ON FUNCTION private.layan_offer_editable_fields() FROM PUBLIC, anon, authenticated;

-- Apply approved owner edits, including the new optional building details.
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
    building_floors = r.building_floors,
    building_units_count = r.building_units_count,
    building_available_units_count = r.building_available_units_count,
    land_ownership_authority = r.land_ownership_authority,
    land_permit_details = r.land_permit_details,
    land_utilities = r.land_utilities,
    land_zoning = r.land_zoning,
    total_price = r.total_price,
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
$f$;

REVOKE ALL ON FUNCTION private.layan_apply_offer_changes(bigint, jsonb)
  FROM PUBLIC, anon, authenticated;

-- Guest submissions are held as private JSON until the owner publishes them.
-- Copy the three optional building fields only after the owner-only publish RPC
-- has created and linked the public offer.
CREATE OR REPLACE FUNCTION private.layan_copy_guest_building_details_to_offer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.published_offer_id IS NOT NULL THEN
    UPDATE public.property_offers
    SET
      building_floors = CASE
        WHEN NEW.payload->>'property_type' IN ('عمارة','برج')
        THEN NULLIF(NEW.payload->>'building_floors','')::integer
        ELSE NULL
      END,
      building_units_count = CASE
        WHEN NEW.payload->>'property_type' IN ('عمارة','برج')
        THEN NULLIF(NEW.payload->>'building_units_count','')::integer
        ELSE NULL
      END,
      building_available_units_count = CASE
        WHEN NEW.payload->>'property_type' IN ('عمارة','برج')
        THEN NULLIF(NEW.payload->>'building_available_units_count','')::integer
        ELSE NULL
      END
    WHERE id = NEW.published_offer_id;
  END IF;
  RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION private.layan_copy_guest_building_details_to_offer()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guest_property_copy_building_details_to_offer
  ON private.guest_property_submissions;

CREATE TRIGGER guest_property_copy_building_details_to_offer
AFTER UPDATE OF published_offer_id ON private.guest_property_submissions
FOR EACH ROW
WHEN (
  NEW.published_offer_id IS NOT NULL
  AND NEW.published_offer_id IS DISTINCT FROM OLD.published_offer_id
)
EXECUTE FUNCTION private.layan_copy_guest_building_details_to_offer();

NOTIFY pgrst, 'reload schema';
