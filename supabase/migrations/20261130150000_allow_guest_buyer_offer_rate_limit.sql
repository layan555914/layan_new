-- Keep guest buyer offers compatible with the shared rate limiter.
-- The intake edge function already submits buyer_offer; allow it without
-- changing the existing property, buyer, upload, or service limits.
ALTER TABLE private.guest_submission_rate_events
  DROP CONSTRAINT IF EXISTS guest_submission_rate_events_submission_kind_check;

ALTER TABLE private.guest_submission_rate_events
  ADD CONSTRAINT guest_submission_rate_events_submission_kind_check
  CHECK (submission_kind = ANY (ARRAY['property'::text, 'buyer'::text, 'upload'::text, 'service'::text, 'buyer_offer'::text]));

CREATE OR REPLACE FUNCTION public.layan_guest_take_rate_slot(
  p_kind text,
  p_fingerprint_hash text,
  p_limit integer DEFAULT 5,
  p_window_minutes integer DEFAULT 60
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_count integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     OR p_kind NOT IN ('property','buyer','upload','service','buyer_offer')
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

REVOKE ALL ON FUNCTION public.layan_guest_take_rate_slot(text,text,integer,integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_guest_take_rate_slot(text,text,integer,integer) TO service_role;
