-- Add exchange as a supported property-offer transaction purpose.
-- Existing sale, rental, and assignment records remain unchanged.
ALTER TABLE public.property_offers
  DROP CONSTRAINT IF EXISTS property_offers_listing_purpose_check,
  ADD CONSTRAINT property_offers_listing_purpose_check
    CHECK (listing_purpose = ANY (ARRAY[
      'بيع'::text,
      'إيجار'::text,
      'تنازل'::text,
      'استبدال'::text
    ]));
