-- Public, anonymized customer-request board. Additive only; apply after explicit DB approval.
ALTER TABLE private.service_matching_requests
  ADD COLUMN IF NOT EXISTS public_board_consent boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.service_request_board (
  request_id uuid PRIMARY KEY REFERENCES private.service_matching_requests(id) ON DELETE CASCADE,
  public_summary text NOT NULL CHECK (char_length(btrim(public_summary)) BETWEEN 12 AND 280),
  published_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.service_request_board ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_request_board FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.layan_public_service_request_board(p_limit integer DEFAULT 30)
RETURNS TABLE (
  request_id uuid, service_type text, city text, public_summary text,
  request_status text, published_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  SELECT b.request_id, r.service_type, r.city, b.public_summary,
    CASE WHEN r.status IN ('closed','rejected') THEN 'مكتمل' ELSE 'قيد المتابعة' END,
    b.published_at
  FROM public.service_request_board b
  JOIN private.service_matching_requests r ON r.id=b.request_id
  WHERE r.status NOT IN ('rejected')
  ORDER BY b.published_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit,30),1),60);
$function$;
REVOKE ALL ON FUNCTION public.layan_public_service_request_board(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.layan_public_service_request_board(integer) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.layan_admin_set_service_request_public(
  p_request_id uuid, p_public_summary text, p_publish boolean DEFAULT true
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_summary text := btrim(COALESCE(p_public_summary,''));
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'نشر ملخص الطلب متاح لفريق الإدارة فقط' USING ERRCODE='42501';
  END IF;
  IF p_publish IS DISTINCT FROM true THEN
    DELETE FROM public.service_request_board WHERE request_id=p_request_id;
    RETURN true;
  END IF;
  IF char_length(v_summary) NOT BETWEEN 12 AND 280
     OR v_summary ~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}'
     OR v_summary ~ '([+]?[0-9][0-9 ()-]{7,}[0-9])' THEN
    RAISE EXCEPTION 'اكتب ملخصًا عامًا مختصرًا دون أرقام أو بريد أو بيانات شخصية' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM private.service_matching_requests
    WHERE id=p_request_id AND public_board_consent=true AND status NOT IN ('rejected')
  ) THEN
    RAISE EXCEPTION 'لا توجد موافقة من العميل على نشر ملخص مجهول الهوية' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.service_request_board(request_id,public_summary)
  VALUES(p_request_id,v_summary)
  ON CONFLICT(request_id) DO UPDATE SET public_summary=EXCLUDED.public_summary,updated_at=now();
  RETURN true;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_admin_set_service_request_public(uuid,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_set_service_request_public(uuid,text,boolean) TO authenticated;

-- Preserve the existing private intake contract while storing the customer's optional board consent.
CREATE OR REPLACE FUNCTION public.layan_service_matching_submit(
  p_id uuid, p_payload jsonb, p_fingerprint_hash text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_category text; v_type text; v_city text; v_name text; v_phone text;
  v_details jsonb; v_public_consent boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service requests must pass through the private intake service' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_payload) <> 'object' OR p_fingerprint_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'بيانات الطلب غير صالحة' USING ERRCODE='22023';
  END IF;
  v_category := p_payload->>'category';
  v_type := btrim(COALESCE(p_payload->>'service_type',''));
  v_city := btrim(COALESCE(p_payload->>'city',''));
  v_name := btrim(COALESCE(p_payload->>'customer_name',''));
  v_phone := regexp_replace(COALESCE(p_payload->>'customer_phone',''), '\\s','','g');
  v_details := COALESCE(p_payload->'details','{}'::jsonb);
  v_public_consent := COALESCE((p_payload->>'public_board_consent')::boolean,false);
  IF v_category NOT IN ('finishing','service','developer','company')
     OR char_length(v_type) NOT BETWEEN 2 AND 120
     OR char_length(v_city) NOT BETWEEN 2 AND 100
     OR char_length(v_name) NOT BETWEEN 2 AND 120
     OR v_phone !~ '^[0-9+() -]{7,20}$'
     OR p_payload->>'contact_preference' NOT IN ('phone','whatsapp','either')
     OR p_payload->>'contact_consent' IS DISTINCT FROM 'true'
     OR jsonb_typeof(v_details) <> 'object' OR octet_length(v_details::text) > 12000 THEN
    RAISE EXCEPTION 'يرجى مراجعة بيانات الطلب والموافقة على التواصل' USING ERRCODE='22023';
  END IF;
  INSERT INTO private.service_matching_requests(
    id,category,service_type,city,area,details,customer_name,customer_phone,
    contact_preference,contact_consent,fingerprint_hash,public_board_consent
  ) VALUES (
    p_id,v_category,v_type,v_city,NULLIF(left(btrim(COALESCE(p_payload->>'area','')),100),''),
    v_details,v_name,v_phone,p_payload->>'contact_preference',true,p_fingerprint_hash,v_public_consent
  );
  RETURN p_id;
END
$function$;
REVOKE ALL ON FUNCTION public.layan_service_matching_submit(uuid,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.layan_service_matching_submit(uuid,jsonb,text) TO service_role;

CREATE OR REPLACE FUNCTION public.layan_admin_service_request_public_consent(p_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_consent boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'الاطلاع على موافقات النشر متاح لفريق الإدارة فقط' USING ERRCODE='42501';
  END IF;
  SELECT public_board_consent INTO v_consent FROM private.service_matching_requests WHERE id=p_request_id;
  RETURN COALESCE(v_consent,false);
END
$function$;
REVOKE ALL ON FUNCTION public.layan_admin_service_request_public_consent(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_service_request_public_consent(uuid) TO authenticated;
