-- Keep buyer preference types aligned with every option in buyer.js.
-- Preserve legacy values so existing preferences remain valid.
ALTER TABLE public.buyer_preferences
  DROP CONSTRAINT IF EXISTS buyer_preferences_property_type_check;

ALTER TABLE public.buyer_preferences
  ADD CONSTRAINT buyer_preferences_property_type_check
  CHECK (property_type = ANY (ARRAY[
    'شقة'::text,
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
