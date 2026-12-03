-- Add an apartment count for whole-building property listings.
-- This migration is staged on a feature branch and is NOT applied to Production.
ALTER TABLE public.property_offers
  ADD COLUMN IF NOT EXISTS building_apartment_count integer;

DO $constraint$
BEGIN
  ALTER TABLE public.property_offers
    ADD CONSTRAINT property_offers_building_apartment_count_range_check
    CHECK (building_apartment_count IS NULL OR building_apartment_count BETWEEN 1 AND 10000);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$constraint$;

DO $constraint$
BEGIN
  ALTER TABLE public.property_offers
    ADD CONSTRAINT property_offers_building_apartment_count_type_check
    CHECK (
      (property_type = 'عمارة / برج' AND building_apartment_count IS NOT NULL AND building_apartment_count BETWEEN 1 AND 10000)
      OR (property_type <> 'عمارة / برج' AND building_apartment_count IS NULL)
    ) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$constraint$;

create or replace function private.layan_offer_editable_fields()
returns text[] language sql immutable set search_path = '' as $f$
  select array[
    'title','governorate','city','area','property_type','building_apartment_count','listing_purpose','bedrooms','bathrooms','area_m2','land_area_m2',
    'land_ownership_authority','land_permit_details','land_utilities','land_zoning','total_price','price_on_request','down_payment','paid_amount',
    'remaining_amount','remaining_installments','monthly_installment','assignment_fee','assignment_fee_percentage','transfer_fee',
    'discount_amount','discount_percent','description','image_urls','developer_name','project_name','contact_name','contact_phone',
    'latitude','longitude','rental_period','rental_furnishing','rental_security_deposit','rental_minimum_months'
  ]
$f$;

create or replace function private.layan_apply_offer_changes(p_id bigint, p_changes jsonb)
returns void language plpgsql security definer set search_path = '' as $f$
declare
  r public.property_offers;
begin
  select * into r
  from jsonb_populate_record((select o from public.property_offers o where o.id = p_id), p_changes);

  update public.property_offers o set
    title = r.title,
    governorate = r.governorate,
    city = r.city,
    area = r.area,
    property_type = r.property_type,
    building_apartment_count = r.building_apartment_count,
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
  where o.id = p_id;
end
$f$;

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
    property_type,building_apartment_count,rental_period,rental_furnishing,rental_security_deposit,rental_minimum_months,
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
    s.payload->>'property_type',NULLIF(s.payload->>'building_apartment_count','')::integer,s.payload->>'rental_period',s.payload->>'rental_furnishing',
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

NOTIFY pgrst, 'reload schema';
