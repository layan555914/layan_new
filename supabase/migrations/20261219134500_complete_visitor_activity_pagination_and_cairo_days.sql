-- ASYUT AQAR visitor analytics follow-up.
-- This migration is prepared for review only; it is not applied by this change.
-- 1) Add a cursor-paginated activity RPC without replacing the legacy endpoint.
-- 2) Group daily visitor sessions by Africa/Cairo calendar date.
-- Existing activity rows are preserved.

-- ---------------------------------------------------------------------------
-- 1) Stable activity pagination
-- ---------------------------------------------------------------------------
-- Supports the deterministic created_at/id cursor and descending ordering.
CREATE INDEX IF NOT EXISTS layan_activity_events_created_id_idx
  ON public.layan_activity_events (created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION public.layan_admin_activity_page(
  p_days integer DEFAULT 30,
  p_user uuid DEFAULT NULL,
  p_type text DEFAULT NULL,
  p_limit integer DEFAULT 500,
  p_before_created_at timestamptz DEFAULT NULL,
  p_before_id bigint DEFAULT NULL
)
RETURNS SETOF public.layan_activity_events
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'هذا الإجراء متاح لإدارة أسيوط عقار فقط' USING ERRCODE = '42501';
  END IF;

  IF (p_before_created_at IS NULL) <> (p_before_id IS NULL) THEN
    RAISE EXCEPTION 'مؤشر ترقيم الصفحات غير مكتمل' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT e.*
  FROM public.layan_activity_events e
  WHERE e.created_at > now() - make_interval(days => LEAST(GREATEST(p_days, 1), 365))
    AND (p_user IS NULL OR e.user_id = p_user)
    AND (p_type IS NULL OR p_type = '' OR e.event_type = p_type)
    AND (
      p_before_created_at IS NULL
      OR (e.created_at, e.id) < (p_before_created_at, p_before_id)
    )
  ORDER BY e.created_at DESC, e.id DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 5000);
END
$function$;

REVOKE ALL ON FUNCTION public.layan_admin_activity_page(integer, uuid, text, integer, timestamptz, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_activity_page(integer, uuid, text, integer, timestamptz, bigint) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2) Daily summary uses Cairo calendar days, while preserving all existing
--    session, region, page-view, contact and listing definitions.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.layan_admin_activity_summary(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_since timestamptz := now() - make_interval(days => LEAST(GREATEST(p_days, 1), 365));
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'هذا الإجراء متاح لإدارة أسيوط عقار فقط' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'visits', (
      SELECT count(*) FROM public.layan_activity_events
      WHERE created_at > v_since AND event_type = 'page_view'
    ),
    'visitors', (
      SELECT count(DISTINCT session_id) FROM public.layan_activity_events
      WHERE created_at > v_since AND event_type = 'page_view'
    ),
    'contacts', (
      SELECT count(*) FROM public.layan_activity_events
      WHERE created_at > v_since AND event_type IN ('contact_call','contact_whatsapp')
    ),
    'new_users', (
      SELECT count(*) FROM auth.users WHERE created_at > v_since
    ),
    'by_region', COALESCE((
      SELECT jsonb_agg(x)
      FROM (
        SELECT region, count(*) AS visitors
        FROM (
          SELECT session_id,
                 (array_agg(COALESCE(region, 'غير معروف')
                   ORDER BY CASE
                              WHEN region IS NULL OR btrim(region) = ''
                                OR region IN ('مصر · غير محدد', 'غير معروف', 'غير محدد')
                                OR region LIKE '%(تقريبي)' OR region ~ '[A-Za-z]' THEN 3
                              WHEN region IN ('مصر', 'السعودية', 'الإمارات', 'الكويت', 'قطر', 'البحرين', 'عُمان', 'الأردن', 'ليبيا', 'المملكة المتحدة') THEN 2
                              ELSE 0
                            END,
                            created_at DESC))[1] AS region
          FROM public.layan_activity_events
          WHERE created_at > v_since
            AND session_id IN (
              SELECT DISTINCT session_id
              FROM public.layan_activity_events
              WHERE created_at > v_since AND event_type = 'page_view'
            )
          GROUP BY session_id
        ) session_regions
        GROUP BY region
        ORDER BY visitors DESC
        LIMIT 20
      ) x
    ), '[]'::jsonb),
    'by_page', COALESCE((
      SELECT jsonb_agg(x)
      FROM (
        SELECT page, count(*) AS views
        FROM public.layan_activity_events
        WHERE created_at > v_since AND event_type = 'page_view'
        GROUP BY page
        ORDER BY views DESC
        LIMIT 15
      ) x
    ), '[]'::jsonb),
    'by_day', COALESCE((
      SELECT jsonb_agg(x ORDER BY day)
      FROM (
        SELECT (created_at AT TIME ZONE 'Africa/Cairo')::date AS day,
               count(DISTINCT session_id) AS visitors
        FROM public.layan_activity_events
        WHERE created_at > v_since AND event_type = 'page_view'
        GROUP BY 1
      ) x
    ), '[]'::jsonb),
    'top_listings', COALESCE((
      SELECT jsonb_agg(x)
      FROM (
        SELECT listing_id,
               count(*) FILTER (WHERE event_type = 'listing_view') AS views,
               count(*) FILTER (WHERE event_type IN ('contact_call','contact_whatsapp')) AS contacts
        FROM public.layan_activity_events
        WHERE created_at > v_since AND listing_id IS NOT NULL
        GROUP BY listing_id
        ORDER BY contacts DESC, views DESC
        LIMIT 15
      ) x
    ), '[]'::jsonb)
  );
END
$function$;

REVOKE ALL ON FUNCTION public.layan_admin_activity_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_activity_summary(integer) TO authenticated;
