-- Reinstall the public-summary guard from the reviewed migration source.
-- This ensures the PostgreSQL regex receives a single escaped dot and rejects email addresses.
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
