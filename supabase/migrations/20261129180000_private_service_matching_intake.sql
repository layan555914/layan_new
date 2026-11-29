-- Private intake for "اطلب خدمة أو شركة".
-- Additive only. Apply only after explicit production migration approval.
-- Extend the existing private guest rate limiter with a separate service-request bucket.
ALTER TABLE private.guest_submission_rate_events
  DROP CONSTRAINT IF EXISTS guest_submission_rate_events_submission_kind_check;
ALTER TABLE private.guest_submission_rate_events
  ADD CONSTRAINT guest_submission_rate_events_submission_kind_check
  CHECK (submission_kind IN ('property','buyer','upload','service'));

CREATE OR REPLACE FUNCTION public.layan_guest_take_rate_slot(
  p_kind text, p_fingerprint_hash text, p_limit integer DEFAULT 5, p_window_minutes integer DEFAULT 60
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_count integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     OR p_kind NOT IN ('property','buyer','upload','service')
     OR p_fingerprint_hash !~ '^[0-9a-f]{64}$'
     OR p_limit < 1 OR p_limit > 30
     OR p_window_minutes < 1 OR p_window_minutes > 1440 THEN
    RAISE EXCEPTION 'Invalid guest rate-limit request' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_kind || ':' || p_fingerprint_hash, 0));
  DELETE FROM private.guest_submission_rate_events WHERE created_at < now() - interval '2 days';
  SELECT count(*) INTO v_count FROM private.guest_submission_rate_events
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

CREATE TABLE IF NOT EXISTS private.service_matching_requests (
  id uuid PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('finishing','service','developer','company')),
  service_type text NOT NULL CHECK (char_length(btrim(service_type)) BETWEEN 2 AND 120),
  city text NOT NULL CHECK (char_length(btrim(city)) BETWEEN 2 AND 100),
  area text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  customer_name text NOT NULL CHECK (char_length(btrim(customer_name)) BETWEEN 2 AND 120),
  customer_phone text NOT NULL CHECK (customer_phone ~ '^[0-9+() -]{7,20}$'),
  contact_preference text NOT NULL DEFAULT 'phone' CHECK (contact_preference IN ('phone','whatsapp','either')),
  contact_consent boolean NOT NULL DEFAULT false CHECK (contact_consent = true),
  privacy_version text NOT NULL DEFAULT 'service-matching-v1',
  fingerprint_hash text NOT NULL CHECK (fingerprint_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','collecting_offers','offers_ready','introduced','closed','rejected')),
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS service_matching_requests_status_created_idx
  ON private.service_matching_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS service_matching_requests_phone_created_idx
  ON private.service_matching_requests(customer_phone, created_at DESC);
REVOKE ALL ON private.service_matching_requests FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE private.service_matching_requests ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS private.service_matching_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES private.service_matching_requests(id) ON DELETE CASCADE,
  provider_name text NOT NULL CHECK (char_length(btrim(provider_name)) BETWEEN 2 AND 180),
  provider_category text NOT NULL CHECK (char_length(btrim(provider_category)) BETWEEN 2 AND 100),
  offer_title text NOT NULL CHECK (char_length(btrim(offer_title)) BETWEEN 2 AND 180),
  price_min numeric(14,2) CHECK (price_min IS NULL OR price_min >= 0),
  price_max numeric(14,2) CHECK (price_max IS NULL OR price_max >= 0),
  price_note text CHECK (price_note IS NULL OR char_length(price_note) <= 500),
  estimated_duration text CHECK (estimated_duration IS NULL OR char_length(estimated_duration) <= 120),
  scope_details text NOT NULL CHECK (char_length(btrim(scope_details)) BETWEEN 2 AND 3000),
  referral_terms text CHECK (referral_terms IS NULL OR char_length(referral_terms) <= 1000),
  provider_contact_private text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','shared_with_customer','selected','declined','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CHECK (price_min IS NULL OR price_max IS NULL OR price_max >= price_min)
);
CREATE INDEX IF NOT EXISTS service_matching_offers_request_idx
  ON private.service_matching_offers(request_id, created_at DESC);
REVOKE ALL ON private.service_matching_offers FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE private.service_matching_offers ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.layan_service_matching_submit(
  p_id uuid, p_payload jsonb, p_fingerprint_hash text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_category text;
  v_type text;
  v_city text;
  v_name text;
  v_phone text;
  v_details jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service requests must pass through the private intake service' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_payload) <> 'object'
     OR p_fingerprint_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'بيانات الطلب غير صالحة' USING ERRCODE='22023';
  END IF;
  v_category := p_payload->>'category';
  v_type := btrim(COALESCE(p_payload->>'service_type',''));
  v_city := btrim(COALESCE(p_payload->>'city',''));
  v_name := btrim(COALESCE(p_payload->>'customer_name',''));
  v_phone := regexp_replace(COALESCE(p_payload->>'customer_phone',''), '\s','','g');
  v_details := COALESCE(p_payload->'details','{}'::jsonb);
  IF v_category NOT IN ('finishing','service','developer','company')
     OR char_length(v_type) NOT BETWEEN 2 AND 120
     OR char_length(v_city) NOT BETWEEN 2 AND 100
     OR char_length(v_name) NOT BETWEEN 2 AND 120
     OR v_phone !~ '^[0-9+() -]{7,20}$'
     OR p_payload->>'contact_preference' NOT IN ('phone','whatsapp','either')
     OR p_payload->>'contact_consent' IS DISTINCT FROM 'true'
     OR jsonb_typeof(v_details) <> 'object'
     OR octet_length(v_details::text) > 12000 THEN
    RAISE EXCEPTION 'يرجى مراجعة بيانات الطلب والموافقة على التواصل' USING ERRCODE='22023';
  END IF;
  INSERT INTO private.service_matching_requests(
    id, category, service_type, city, area, details, customer_name,
    customer_phone, contact_preference, contact_consent, fingerprint_hash
  ) VALUES (
    p_id, v_category, v_type, v_city,
    NULLIF(left(btrim(COALESCE(p_payload->>'area','')),100),''),
    v_details, v_name, v_phone, p_payload->>'contact_preference',
    true, p_fingerprint_hash
  );
  RETURN p_id;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_service_matching_submit(uuid,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_service_matching_submit(uuid,jsonb,text) TO service_role;

CREATE OR REPLACE FUNCTION private.layan_admin_list_service_matching_requests(
  p_status text DEFAULT NULL, p_limit integer DEFAULT 100
) RETURNS TABLE (
  id uuid, category text, service_type text, city text, area text, details jsonb,
  customer_name text, customer_phone text, contact_preference text, status text,
  admin_notes text, created_at timestamptz, offer_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'طلبات الخدمات متاحة لفريق الإدارة فقط' USING ERRCODE='42501';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('new','reviewing','collecting_offers','offers_ready','introduced','closed','rejected') THEN
    RAISE EXCEPTION 'فلتر الحالة غير صحيح' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  SELECT r.id,r.category,r.service_type,r.city,r.area,r.details,
         r.customer_name,r.customer_phone,r.contact_preference,r.status,
         r.admin_notes,r.created_at,count(o.id)
  FROM private.service_matching_requests r
  LEFT JOIN private.service_matching_offers o ON o.request_id=r.id
  WHERE p_status IS NULL OR r.status=p_status
  GROUP BY r.id
  ORDER BY r.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit,100),1),300);
END
$function$;
REVOKE ALL ON FUNCTION private.layan_admin_list_service_matching_requests(text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.layan_admin_list_service_matching_requests(text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION private.layan_admin_add_service_matching_offer(
  p_request_id uuid, p_provider_name text, p_provider_category text,
  p_offer_title text, p_price_min numeric, p_price_max numeric,
  p_price_note text, p_estimated_duration text, p_scope_details text,
  p_referral_terms text DEFAULT NULL, p_provider_contact_private text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'إضافة العروض متاحة لفريق الإدارة فقط' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM private.service_matching_requests WHERE id=p_request_id AND status NOT IN ('closed','rejected')) THEN
    RAISE EXCEPTION 'الطلب غير متاح لإضافة عرض' USING ERRCODE='22023';
  END IF;
  INSERT INTO private.service_matching_offers(
    request_id,provider_name,provider_category,offer_title,price_min,price_max,
    price_note,estimated_duration,scope_details,referral_terms,provider_contact_private,created_by
  ) VALUES (
    p_request_id,left(btrim(p_provider_name),180),left(btrim(p_provider_category),100),
    left(btrim(p_offer_title),180),p_price_min,p_price_max,left(p_price_note,500),
    left(p_estimated_duration,120),left(btrim(p_scope_details),3000),
    left(p_referral_terms,1000),left(p_provider_contact_private,500),auth.uid()
  ) RETURNING id INTO v_id;
  UPDATE private.service_matching_requests SET status='offers_ready',updated_at=now() WHERE id=p_request_id;
  RETURN v_id;
END
$function$;
REVOKE ALL ON FUNCTION private.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION private.layan_admin_update_service_matching_status(
  p_request_id uuid, p_status text, p_admin_notes text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'تحديث الطلبات متاح لفريق الإدارة فقط' USING ERRCODE='42501';
  END IF;
  IF p_status NOT IN ('new','reviewing','collecting_offers','offers_ready','introduced','closed','rejected')
     OR length(COALESCE(p_admin_notes,'')) > 5000 THEN
    RAISE EXCEPTION 'بيانات التحديث غير صالحة' USING ERRCODE='22023';
  END IF;
  UPDATE private.service_matching_requests
     SET status=p_status, admin_notes=COALESCE(p_admin_notes,admin_notes),
         updated_at=now(), reviewed_at=CASE WHEN p_status <> 'new' THEN now() ELSE reviewed_at END,
         reviewed_by=auth.uid()
   WHERE id=p_request_id;
  RETURN FOUND;
END
$function$;
REVOKE ALL ON FUNCTION private.layan_admin_update_service_matching_status(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.layan_admin_update_service_matching_status(uuid,text,text) TO authenticated;

-- Match the platform's existing public invoker-facade pattern for authenticated admin RPCs.
GRANT USAGE ON SCHEMA private TO authenticated;
REVOKE ALL ON FUNCTION private.layan_admin_list_service_matching_requests(text,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.layan_admin_update_service_matching_status(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.layan_admin_list_service_matching_requests(text,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION private.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.layan_admin_update_service_matching_status(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.layan_admin_list_service_matching_requests(p_status text DEFAULT NULL,p_limit integer DEFAULT 100)
RETURNS TABLE (
  id uuid,category text,service_type text,city text,area text,details jsonb,
  customer_name text,customer_phone text,contact_preference text,status text,
  admin_notes text,created_at timestamptz,offer_count bigint
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $function$
  SELECT * FROM private.layan_admin_list_service_matching_requests(p_status,p_limit);
$function$;

CREATE OR REPLACE FUNCTION public.layan_admin_add_service_matching_offer(
  p_request_id uuid,p_provider_name text,p_provider_category text,p_offer_title text,
  p_price_min numeric,p_price_max numeric,p_price_note text,p_estimated_duration text,
  p_scope_details text,p_referral_terms text DEFAULT NULL,p_provider_contact_private text DEFAULT NULL
) RETURNS uuid
LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $function$
  SELECT private.layan_admin_add_service_matching_offer(
    p_request_id,p_provider_name,p_provider_category,p_offer_title,p_price_min,p_price_max,
    p_price_note,p_estimated_duration,p_scope_details,p_referral_terms,p_provider_contact_private
  );
$function$;

CREATE OR REPLACE FUNCTION public.layan_admin_update_service_matching_status(
  p_request_id uuid,p_status text,p_admin_notes text DEFAULT NULL
) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $function$
  SELECT private.layan_admin_update_service_matching_status(p_request_id,p_status,p_admin_notes);
$function$;

REVOKE ALL ON FUNCTION public.layan_admin_list_service_matching_requests(text,integer) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.layan_admin_update_service_matching_status(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_list_service_matching_requests(text,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.layan_admin_update_service_matching_status(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION private.layan_admin_list_service_matching_offers(p_request_id uuid)
RETURNS TABLE (
  id uuid,provider_name text,provider_category text,offer_title text,
  price_min numeric,price_max numeric,price_note text,estimated_duration text,
  scope_details text,referral_terms text,provider_contact_private text,status text,created_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'عروض الطلبات متاحة لفريق الإدارة فقط' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT o.id,o.provider_name,o.provider_category,o.offer_title,o.price_min,o.price_max,
    o.price_note,o.estimated_duration,o.scope_details,o.referral_terms,o.provider_contact_private,o.status,o.created_at
  FROM private.service_matching_offers o WHERE o.request_id=p_request_id ORDER BY o.created_at DESC;
END
$function$;
REVOKE ALL ON FUNCTION private.layan_admin_list_service_matching_offers(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.layan_admin_list_service_matching_offers(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.layan_admin_list_service_matching_offers(p_request_id uuid)
RETURNS TABLE (
  id uuid,provider_name text,provider_category text,offer_title text,
  price_min numeric,price_max numeric,price_note text,estimated_duration text,
  scope_details text,referral_terms text,provider_contact_private text,status text,created_at timestamptz
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $function$ SELECT * FROM private.layan_admin_list_service_matching_offers(p_request_id); $function$;
REVOKE ALL ON FUNCTION public.layan_admin_list_service_matching_offers(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_list_service_matching_offers(uuid) TO authenticated;

-- No customer/provider/public SELECT policy is created. Contact details and all offers stay private.

     OR p_limit < 1 OR p_limit > 30
     OR p_window_minutes < 1 OR p_window_minutes > 1440 THEN
    RAISE EXCEPTION 'Invalid guest rate-limit request' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_kind || ':' || p_fingerprint_hash, 0));
  DELETE FROM private.guest_submission_rate_events WHERE created_at < now() - interval '2 days';
  SELECT count(*) INTO v_count FROM private.guest_submission_rate_events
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

CREATE TABLE IF NOT EXISTS private.service_matching_requests (
  id uuid PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('finishing','service','developer','company')),
  service_type text NOT NULL CHECK (char_length(btrim(service_type)) BETWEEN 2 AND 120),
  city text NOT NULL CHECK (char_length(btrim(city)) BETWEEN 2 AND 100),
  area text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  customer_name text NOT NULL CHECK (char_length(btrim(customer_name)) BETWEEN 2 AND 120),
  customer_phone text NOT NULL CHECK (customer_phone ~ '^[0-9+() -]{7,20}$'),
  contact_preference text NOT NULL DEFAULT 'phone' CHECK (contact_preference IN ('phone','whatsapp','either')),
  contact_consent boolean NOT NULL DEFAULT false CHECK (contact_consent = true),
  privacy_version text NOT NULL DEFAULT 'service-matching-v1',
  fingerprint_hash text NOT NULL CHECK (fingerprint_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','collecting_offers','offers_ready','introduced','closed','rejected')),
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS service_matching_requests_status_created_idx
  ON private.service_matching_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS service_matching_requests_phone_created_idx
  ON private.service_matching_requests(customer_phone, created_at DESC);
REVOKE ALL ON private.service_matching_requests FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE private.service_matching_requests ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS private.service_matching_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES private.service_matching_requests(id) ON DELETE CASCADE,
  provider_name text NOT NULL CHECK (char_length(btrim(provider_name)) BETWEEN 2 AND 180),
  provider_category text NOT NULL CHECK (char_length(btrim(provider_category)) BETWEEN 2 AND 100),
  offer_title text NOT NULL CHECK (char_length(btrim(offer_title)) BETWEEN 2 AND 180),
  price_min numeric(14,2) CHECK (price_min IS NULL OR price_min >= 0),
  price_max numeric(14,2) CHECK (price_max IS NULL OR price_max >= 0),
  price_note text CHECK (price_note IS NULL OR char_length(price_note) <= 500),
  estimated_duration text CHECK (estimated_duration IS NULL OR char_length(estimated_duration) <= 120),
  scope_details text NOT NULL CHECK (char_length(btrim(scope_details)) BETWEEN 2 AND 3000),
  referral_terms text CHECK (referral_terms IS NULL OR char_length(referral_terms) <= 1000),
  provider_contact_private text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','shared_with_customer','selected','declined','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CHECK (price_min IS NULL OR price_max IS NULL OR price_max >= price_min)
);
CREATE INDEX IF NOT EXISTS service_matching_offers_request_idx
  ON private.service_matching_offers(request_id, created_at DESC);
REVOKE ALL ON private.service_matching_offers FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE private.service_matching_offers ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.layan_service_matching_submit(
  p_id uuid, p_payload jsonb, p_fingerprint_hash text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_category text;
  v_type text;
  v_city text;
  v_name text;
  v_phone text;
  v_details jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service requests must pass through the private intake service' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_payload) <> 'object'
     OR p_fingerprint_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'بيانات الطلب غير صالحة' USING ERRCODE='22023';
  END IF;
  v_category := p_payload->>'category';
  v_type := btrim(COALESCE(p_payload->>'service_type',''));
  v_city := btrim(COALESCE(p_payload->>'city',''));
  v_name := btrim(COALESCE(p_payload->>'customer_name',''));
  v_phone := regexp_replace(COALESCE(p_payload->>'customer_phone',''), '\s','','g');
  v_details := COALESCE(p_payload->'details','{}'::jsonb);
  IF v_category NOT IN ('finishing','service','developer','company')
     OR char_length(v_type) NOT BETWEEN 2 AND 120
     OR char_length(v_city) NOT BETWEEN 2 AND 100
     OR char_length(v_name) NOT BETWEEN 2 AND 120
     OR v_phone !~ '^[0-9+() -]{7,20}$'
     OR p_payload->>'contact_preference' NOT IN ('phone','whatsapp','either')
     OR p_payload->>'contact_consent' IS DISTINCT FROM 'true'
     OR jsonb_typeof(v_details) <> 'object'
     OR octet_length(v_details::text) > 12000 THEN
    RAISE EXCEPTION 'يرجى مراجعة بيانات الطلب والموافقة على التواصل' USING ERRCODE='22023';
  END IF;
  INSERT INTO private.service_matching_requests(
    id, category, service_type, city, area, details, customer_name,
    customer_phone, contact_preference, contact_consent, fingerprint_hash
  ) VALUES (
    p_id, v_category, v_type, v_city,
    NULLIF(left(btrim(COALESCE(p_payload->>'area','')),100),''),
    v_details, v_name, v_phone, p_payload->>'contact_preference',
    true, p_fingerprint_hash
  );
  RETURN p_id;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_service_matching_submit(uuid,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_service_matching_submit(uuid,jsonb,text) TO service_role;

CREATE OR REPLACE FUNCTION private.layan_admin_list_service_matching_requests(
  p_status text DEFAULT NULL, p_limit integer DEFAULT 100
) RETURNS TABLE (
  id uuid, category text, service_type text, city text, area text, details jsonb,
  customer_name text, customer_phone text, contact_preference text, status text,
  admin_notes text, created_at timestamptz, offer_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'طلبات الخدمات متاحة لفريق الإدارة فقط' USING ERRCODE='42501';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('new','reviewing','collecting_offers','offers_ready','introduced','closed','rejected') THEN
    RAISE EXCEPTION 'فلتر الحالة غير صحيح' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  SELECT r.id,r.category,r.service_type,r.city,r.area,r.details,
         r.customer_name,r.customer_phone,r.contact_preference,r.status,
         r.admin_notes,r.created_at,count(o.id)
  FROM private.service_matching_requests r
  LEFT JOIN private.service_matching_offers o ON o.request_id=r.id
  WHERE p_status IS NULL OR r.status=p_status
  GROUP BY r.id
  ORDER BY r.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit,100),1),300);
END
$function$;
REVOKE ALL ON FUNCTION private.layan_admin_list_service_matching_requests(text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.layan_admin_list_service_matching_requests(text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION private.layan_admin_add_service_matching_offer(
  p_request_id uuid, p_provider_name text, p_provider_category text,
  p_offer_title text, p_price_min numeric, p_price_max numeric,
  p_price_note text, p_estimated_duration text, p_scope_details text,
  p_referral_terms text DEFAULT NULL, p_provider_contact_private text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'إضافة العروض متاحة لفريق الإدارة فقط' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM private.service_matching_requests WHERE id=p_request_id AND status NOT IN ('closed','rejected')) THEN
    RAISE EXCEPTION 'الطلب غير متاح لإضافة عرض' USING ERRCODE='22023';
  END IF;
  INSERT INTO private.service_matching_offers(
    request_id,provider_name,provider_category,offer_title,price_min,price_max,
    price_note,estimated_duration,scope_details,referral_terms,provider_contact_private,created_by
  ) VALUES (
    p_request_id,left(btrim(p_provider_name),180),left(btrim(p_provider_category),100),
    left(btrim(p_offer_title),180),p_price_min,p_price_max,left(p_price_note,500),
    left(p_estimated_duration,120),left(btrim(p_scope_details),3000),
    left(p_referral_terms,1000),left(p_provider_contact_private,500),auth.uid()
  ) RETURNING id INTO v_id;
  UPDATE private.service_matching_requests SET status='offers_ready',updated_at=now() WHERE id=p_request_id;
  RETURN v_id;
END
$function$;
REVOKE ALL ON FUNCTION private.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.layan_admin_add_service_matching_offer(uuid,text,text,text,numeric,numeric,text,text,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION private.layan_admin_update_service_matching_status(
  p_request_id uuid, p_status text, p_admin_notes text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'تحديث الطلبات متاح لفريق الإدارة فقط' USING ERRCODE='42501';
  END IF;
  IF p_status NOT IN ('new','reviewing','collecting_offers','offers_ready','introduced','closed','rejected')
     OR length(COALESCE(p_admin_notes,'')) > 5000 THEN
    RAISE EXCEPTION 'بيانات التحديث غير صالحة' USING ERRCODE='22023';
  END IF;
  UPDATE private.service_matching_requests
     SET status=p_status, admin_notes=COALESCE(p_admin_notes,admin_notes),
         updated_at=now(), reviewed_at=CASE WHEN p_status <> 'new' THEN now() ELSE reviewed_at END,
         reviewed_by=auth.uid()
   WHERE id=p_request_id;
  RETURN FOUND;
END
$function$;
REVOKE ALL ON FUNCTION private.layan_admin_update_service_matching_status(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.layan_admin_update_service_matching_status(uuid,text,text) TO authenticated;

-- No customer/provider/public SELECT policy is created. Contact details and all offers stay private.16195