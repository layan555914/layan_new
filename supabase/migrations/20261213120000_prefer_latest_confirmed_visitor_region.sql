-- Prefer the latest explicitly selected / consented visitor area over a generic time-zone country.
-- Unknown, approximate, and English timezone-derived labels remain fallback-only.
-- This changes only the dashboard's per-session region label; visit/event totals remain unchanged.
-- Prefer an explicitly selected / consented area even when it was chosen after the first page view.
-- Count only sessions that have a page_view; include later events only to resolve the session's region.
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
        SELECT date_trunc('day', created_at)::date AS day,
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
