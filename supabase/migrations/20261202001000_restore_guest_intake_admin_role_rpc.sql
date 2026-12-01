-- Restore the role helpers required by the guest-intake admin Edge Function.
-- Create them only when absent; preserve the canonical owner/added-admin implementation
-- on projects where the original admin-control migrations have already run.

DO $migration$
BEGIN
  IF to_regprocedure('private.layan_is_owner()') IS NULL THEN
    EXECUTE $create_owner$
      CREATE FUNCTION private.layan_is_owner()
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = ''
      AS $owner_body$
        SELECT auth.uid() IS NOT NULL
           AND EXISTS (
             SELECT 1 FROM private.layan_admins a
              WHERE a.user_id = auth.uid()
           )
      $owner_body$
    $create_owner$;
  END IF;
END
$migration$;

REVOKE ALL ON FUNCTION private.layan_is_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.layan_is_owner() TO authenticated;

DO $migration$
BEGIN
  IF to_regprocedure('public.layan_admin_whoami()') IS NULL THEN
    EXECUTE $create_whoami$
      CREATE FUNCTION public.layan_admin_whoami()
      RETURNS text
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = ''
      AS $whoami_body$
        SELECT CASE
          WHEN private.layan_is_owner() THEN 'owner'
          WHEN auth.uid() IS NOT NULL AND private.layan_is_admin() THEN 'admin'
          ELSE 'none'
        END
      $whoami_body$
    $create_whoami$;
  END IF;
END
$migration$;

REVOKE ALL ON FUNCTION public.layan_admin_whoami() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.layan_admin_whoami() TO authenticated;

notify pgrst, 'reload schema';
