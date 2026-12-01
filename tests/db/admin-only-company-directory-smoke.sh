#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MIGRATIONS="$ROOT_DIR/supabase/migrations"
: "${PGHOST:=127.0.0.1}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGPASSWORD:=postgres}"
: "${PGDATABASE:=asyut_aqar_migration_test}"
export PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE

ADMIN_ID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
USER_ONE="11111111-1111-4111-8111-111111111111"
ENTITY_ID="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
PROFILE_ID="99999999-9999-4999-8999-999999999991"
MEDIA_ID="abababab-abab-4bab-8bab-abababababab"
MEDIA_PATH="admin/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee/abababab-abab-4bab-8bab-abababababac.jpg"

echo "Preparing the private storage schema used by the directory-media migration..."
psql -X -v ON_ERROR_STOP=1 <<'SQL'
CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  public boolean NOT NULL DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text NOT NULL,
  name text NOT NULL,
  UNIQUE(bucket_id,name)
);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION storage.foldername(p_name text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT string_to_array(p_name, '/');
$function$;
GRANT USAGE ON SCHEMA storage TO anon, authenticated;
GRANT SELECT, INSERT, DELETE ON storage.objects TO anon, authenticated;
SQL

echo "Installing the private directory-media contract and the new admin-only policy migration..."
psql -X -v ON_ERROR_STOP=1 -f "$MIGRATIONS/20261123212148_secure_directory_media.sql"
psql -X -v ON_ERROR_STOP=1 -f "$MIGRATIONS/20261201120000_admin_only_company_directory_management.sql"

echo "Checking that owner, representative and manager write paths are closed..."
psql -X -v ON_ERROR_STOP=1 <<'SQL'
DO $admin_only_schema$
BEGIN
  IF has_function_privilege('authenticated','public.company_claim_admin_review(uuid,text,text,text,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.layan_submit_company_profile(jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.layan_company_profile_set_representative_details(uuid,text,text,text,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.company_profile_update_direct(uuid,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.company_entity_profile_update_direct(uuid,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.company_entity_profile_update_submit(uuid,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.company_project_request_submit(uuid,text,uuid,jsonb,text,text,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.company_project_unit_request_submit(uuid,uuid,jsonb,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'A company self-service write RPC remains executable';
  END IF;

  IF NOT has_function_privilege('authenticated','public.layan_admin_update_company_profile(uuid,jsonb)','EXECUTE')
     OR has_function_privilege('anon','public.layan_admin_update_company_profile(uuid,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'The admin company-profile RPC grants are incorrect';
  END IF;

  IF has_table_privilege('authenticated','public.company_claim_requests','INSERT')
     OR has_table_privilege('authenticated','public.company_profiles','INSERT')
     OR has_table_privilege('authenticated','public.company_profiles','UPDATE') THEN
    RAISE EXCEPTION 'Direct owner writes remain available on company claim/profile tables';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='company_profiles'
      AND policyname IN ('company_profiles_owner_submit','company_profiles_update_scope')
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='company_profiles'
      AND policyname='company_profiles_admin_update' AND cmd='UPDATE'
  ) THEN
    RAISE EXCEPTION 'Company profile RLS policies do not enforce admin-only changes';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='company_claim_requests'
      AND cmd='INSERT'
  ) THEN
    RAISE EXCEPTION 'A public company claim insert policy remains';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='directory_media_assets'
      AND policyname IN (
        'directory_media_owner_pending_delete',
        'directory_media_owner_pending_update',
        'directory_media_owner_read',
        'directory_media_verified_manager_insert'
      )
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='directory_media_assets'
      AND policyname='directory_media_admin_insert' AND cmd='INSERT'
  ) THEN
    RAISE EXCEPTION 'Directory media RLS does not enforce admin-only uploads';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname IN (
        'directory_media_storage_owner_pending_delete',
        'directory_media_storage_owner_read',
        'directory_media_storage_verified_upload'
      )
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='directory_media_storage_admin_upload' AND cmd='INSERT'
  ) THEN
    RAISE EXCEPTION 'Directory media storage policies do not enforce admin-only uploads';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='directory_media_assets'
      AND policyname='directory_media_public_approved_read' AND cmd='SELECT'
  ) THEN
    RAISE EXCEPTION 'Public approved-media reads were not preserved';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='marketplace_listing_provider_links'
      AND policyname IN (
        'marketplace_listing_provider_links_verified_manager_insert',
        'marketplace_listing_provider_links_owner_delete'
      )
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='marketplace_listing_provider_links'
      AND policyname='marketplace_listing_provider_links_admin_insert' AND cmd='INSERT'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='marketplace_listing_provider_links'
      AND policyname='marketplace_listing_provider_links_admin_delete' AND cmd='DELETE'
  ) THEN
    RAISE EXCEPTION 'Service provider profile associations must be administrator-managed';
  END IF;

END
$admin_only_schema$;
SQL

echo "Checking the administrator-only company profile RPC..."
psql -X -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$ADMIN_ID',true);
SELECT public.layan_admin_update_company_profile(
  '$PROFILE_ID',
  '{"company_name":"شركة قائمة للاختبار - تحديث الإدارة","description":"تم التحديث من لوحة الإدارة فقط.","services":["إدارة ملفات الشركات"],"gallery_urls":["https://example.invalid/admin-photo.jpg"],"projects":[{"title":"مشروع الإدارة","description":"مشروع أضافته الإدارة."}]}'::jsonb
);
COMMIT;
SQL

psql -X -v ON_ERROR_STOP=1 <<SQL
DO \$admin_profile_saved\$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.company_profiles
    WHERE id='$PROFILE_ID'
      AND company_name='شركة قائمة للاختبار - تحديث الإدارة'
      AND description='تم التحديث من لوحة الإدارة فقط.'
      AND services=ARRAY['إدارة ملفات الشركات']::text[]
      AND projects->0->>'title'='مشروع الإدارة'
  ) THEN RAISE EXCEPTION 'Administrator company profile update was not saved'; END IF;
END
\$admin_profile_saved\$;
SQL

set +e
psql -X -v ON_ERROR_STOP=1 >/tmp/admin-only-company-profile-denied.log 2>&1 <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$USER_ONE',true);
SELECT public.layan_admin_update_company_profile(
  '$PROFILE_ID','{"company_name":"محاولة تعديل من ممثل الشركة"}'::jsonb
);
COMMIT;
SQL
nonadmin_update_status=$?
set -e
if [[ "$nonadmin_update_status" -eq 0 ]] || ! grep -Eqi '42501|إدارة أسيوط عقار فقط|permission denied' /tmp/admin-only-company-profile-denied.log; then
  cat /tmp/admin-only-company-profile-denied.log >&2
  echo "FAIL: a non-admin updated a company profile or the denial was unexpected." >&2
  exit 1
fi

echo "Checking that only an administrator can upload and publish directory media..."
set +e
psql -X -v ON_ERROR_STOP=1 >/tmp/admin-only-media-owner-denied.log 2>&1 <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$USER_ONE',true);
INSERT INTO public.directory_media_assets(
  directory_entity_id,owner_user_id,media_kind,bucket_id,storage_path,status
) VALUES (
  '$ENTITY_ID','$USER_ONE','entity_gallery','asyut-directory-media',
  '$ENTITY_ID/$USER_ONE/abababab-abab-4bab-8bab-abababababac.jpg','pending'
);
COMMIT;
SQL
owner_media_status=$?
set -e
if [[ "$owner_media_status" -eq 0 ]] || ! grep -Eqi 'row-level security|policy|42501' /tmp/admin-only-media-owner-denied.log; then
  cat /tmp/admin-only-media-owner-denied.log >&2
  echo "FAIL: a company representative uploaded media or the denial was unexpected." >&2
  exit 1
fi

psql -X -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$ADMIN_ID',true);
INSERT INTO storage.objects(bucket_id,name)
VALUES ('asyut-directory-media','$MEDIA_PATH');
INSERT INTO public.directory_media_assets(
  id,directory_entity_id,owner_user_id,media_kind,bucket_id,storage_path,
  caption,status,reviewed_by,reviewed_at
) VALUES (
  '$MEDIA_ID','$ENTITY_ID','$ADMIN_ID','entity_gallery','asyut-directory-media',
  '$MEDIA_PATH','صورة أضافتها الإدارة','approved','$ADMIN_ID',now()
);
COMMIT;
SQL

psql -X -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SET LOCAL ROLE anon;
DO \$public_media_read\$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.directory_media_assets
    WHERE id='$MEDIA_ID' AND status='approved'
  ) THEN RAISE EXCEPTION 'Public approved media metadata is no longer visible'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id='asyut-directory-media' AND name='$MEDIA_PATH'
  ) THEN RAISE EXCEPTION 'Public approved media object is no longer readable'; END IF;
END
\$public_media_read\$;
ROLLBACK;
SQL

echo "PASS: company/service profiles, projects and directory media are admin-managed; public approved records remain visible."
