-- Allow the published-content workspace to list active company profiles without
-- giving the browser direct SELECT access to private company profile columns.
CREATE OR REPLACE FUNCTION public.layan_admin_company_profiles_for_placements()
RETURNS TABLE (
  id uuid,
  company_name text,
  category text,
  status text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.layan_is_admin() THEN
    RAISE EXCEPTION 'غير مصرح: يلزم حساب إدارة معتمد'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT cp.id, cp.company_name, cp.category, cp.status, cp.created_at
  FROM public.company_profiles AS cp
  WHERE cp.status = 'active'
  ORDER BY cp.created_at DESC
  LIMIT 500;
END;
$function$;

REVOKE ALL ON FUNCTION public.layan_admin_company_profiles_for_placements()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.layan_admin_company_profiles_for_placements()
  TO authenticated;
