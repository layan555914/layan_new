-- Pin the search_path for SECURITY DEFINER functions in the exposed public schema.
-- All schemas below have CREATE revoked from anon/authenticated/PUBLIC on the live project.
DO $$
DECLARE
  fn record;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS signature, p.prokind
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND NOT EXISTS (
        SELECT 1 FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) cfg
        WHERE cfg LIKE 'search_path=%'
      )
  LOOP
    IF fn.prokind = 'p' THEN
      EXECUTE format(
        'ALTER PROCEDURE %s SET search_path = pg_catalog, public, private, auth, extensions',
        fn.signature
      );
    ELSE
      EXECUTE format(
        'ALTER FUNCTION %s SET search_path = pg_catalog, public, private, auth, extensions',
        fn.signature
      );
    END IF;
  END LOOP;
END
$$;

-- This private immutable SQL helper returns a fixed list of field names and
-- uses only pg_catalog functions/types; pin it to pg_catalog to clear its
-- mutable search_path finding without changing its behavior.
ALTER FUNCTION private.layan_service_editable_fields()
  SET search_path = pg_catalog;

-- Evaluate identity/admin helper calls once per statement, not once per row.
ALTER POLICY supplier_ad_company_links_admin_read
  ON public.supplier_ad_company_links
  USING ((SELECT auth.uid()) IS NOT NULL
         AND (SELECT private.layan_is_admin()));

-- Remove only five exact duplicate permissive policies verified in the live
-- catalog: same table, role, command, USING and WITH CHECK expressions.
-- Keep the original owner-only policy in every case; this does not widen access.
DROP POLICY IF EXISTS company_property_ads_admin_update_all
  ON public.company_property_ads;
DROP POLICY IF EXISTS partner_ad_slots_admin_update_all
  ON public.partner_ad_slots;
DROP POLICY IF EXISTS platform_sponsors_admin_insert_all
  ON public.platform_sponsors;
DROP POLICY IF EXISTS platform_sponsors_admin_update_all
  ON public.platform_sponsors;
DROP POLICY IF EXISTS supplier_ads_admin_update_all
  ON public.supplier_ads;

-- Add indexes for foreign-key columns that are not already covered by a
-- valid index whose leading columns match the FK column list. Do not drop
-- unused indexes: some are uniqueness/constraint indexes or serve rare jobs.
DO $$
DECLARE
  fk record;
  idx_name text;
  col_list text;
  has_covering_index boolean;
BEGIN
  FOR fk IN
    SELECT c.oid, c.conrelid, c.conkey, c.conname,
           ns.nspname AS schema_name, tbl.relname AS table_name
    FROM pg_constraint c
    JOIN pg_class tbl ON tbl.oid = c.conrelid
    JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
    WHERE c.contype = 'f'
      AND ns.nspname IN ('public', 'private')
    ORDER BY ns.nspname, tbl.relname, c.conname
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM pg_index i
      WHERE i.indrelid = fk.conrelid
        AND i.indisvalid
        AND i.indisready
        AND i.indislive
        AND i.indpred IS NULL
        AND i.indexprs IS NULL
        AND i.indnkeyatts >= cardinality(fk.conkey)
        AND NOT EXISTS (
          SELECT 1
          FROM generate_subscripts(fk.conkey, 1) AS k(position)
          WHERE i.indkey[k.position - 1] <> fk.conkey[k.position]
        )
    ) INTO has_covering_index;

    IF NOT has_covering_index THEN
      SELECT string_agg(format('%I', a.attname), ', ' ORDER BY k.ord),
             string_agg(a.attname, '_' ORDER BY k.ord)
      INTO col_list, idx_name
      FROM unnest(fk.conkey) WITH ORDINALITY AS k(attnum, ord)
      JOIN pg_attribute a ON a.attrelid = fk.conrelid AND a.attnum = k.attnum;

      idx_name := left('ix_fk_' || fk.table_name || '_' || idx_name, 60);
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON %I.%I (%s)',
        idx_name, fk.schema_name, fk.table_name, col_list
      );
    END IF;
  END LOOP;
END
$$;
