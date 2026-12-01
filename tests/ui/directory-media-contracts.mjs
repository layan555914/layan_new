import assert from "node:assert/strict";
import fs from "node:fs";

const legacyMigration = fs.readFileSync("supabase/migrations/20261123212148_secure_directory_media.sql", "utf8");
const adminOnlyMigration = fs.readFileSync("supabase/migrations/20261201120000_admin_only_company_directory_management.sql", "utf8");
const media = fs.readFileSync("directory-media.js", "utf8");
const admin = fs.readFileSync("directory-media-admin.js", "utf8");
const company = fs.readFileSync("company-profile.js", "utf8");
const companyHtml = fs.readFileSync("company.html", "utf8");
const adminHtml = fs.readFileSync("directory-admin.html", "utf8");
const companyAdmin = fs.readFileSync("company-profiles-admin.js", "utf8");
const mainAdminHtml = fs.readFileSync("admin.html", "utf8");

assert.match(legacyMigration, /VALUES\s*\(\s*'asyut-directory-media',\s*'asyut-directory-media',\s*false/s,
  "directory media bucket must remain private");
assert.match(legacyMigration, /directory_media_public_approved_read[\s\S]*status = 'approved'/,
  "public metadata reads must require approval");
assert.match(adminOnlyMigration, /DROP POLICY IF EXISTS directory_media_verified_manager_insert/i,
  "manager media uploads must be removed");
assert.match(adminOnlyMigration, /DROP POLICY IF EXISTS directory_media_storage_verified_upload/i,
  "manager storage uploads must be removed");
assert.match(adminOnlyMigration, /CREATE POLICY directory_media_admin_insert[\s\S]*private\.layan_is_admin\(\)/,
  "only administrators may insert published media metadata");
assert.match(adminOnlyMigration, /CREATE POLICY directory_media_storage_admin_upload[\s\S]*private\.layan_is_admin\(\)/,
  "only administrators may upload directory media objects");
assert.match(adminOnlyMigration, /DROP POLICY IF EXISTS directory_media_owner_pending_update/i,
  "owners may not replace pending media");
assert.match(adminOnlyMigration, /REVOKE ALL ON FUNCTION public\.company_project_request_submit/i,
  "company representatives may not submit new project requests");
assert.match(adminOnlyMigration, /REVOKE ALL ON FUNCTION public\.company_profile_update_direct/i,
  "company representatives may not update company profile data");
assert.match(adminOnlyMigration, /DROP POLICY IF EXISTS company_profiles_owner_submit/i,
  "company representatives may not create company profile records");

assert.match(media, /status:"eq\.approved"/, "public gallery must request approved media only");
assert.match(media, /window\.AsyutDirectoryMedia = \{ renderGallery \}/,
  "public profile pages must expose gallery rendering only, not owner upload");
assert.doesNotMatch(company, /AsyutDirectoryMedia\.mountManager/,
  "company profile must not mount an owner media uploader");
assert.doesNotMatch(company, /companyClaimForm|companyClaimOpen|mountManagerEditor|mountApprovedCompanyEditor/,
  "company profiles must not expose claim or self-service edit workflows");
assert.match(company, /تواصل مع إدارة أسيوط عقار/,
  "company profiles must retain the public admin contact link");
assert.match(companyHtml, /directory-media\.js/,
  "company page must continue showing approved media");
assert.doesNotMatch(companyHtml, /company-project-management\.js|company-project-units\.js/,
  "company page must not load company self-service project editors");

assert.match(admin, /rpc\/layan_is_admin/, "media management must verify admin authorization");
assert.match(admin, /mediaAdminUploadForm/, "directory admin must expose the administrator upload form");
assert.match(admin, /status:"approved"/, "administrator uploads must publish as approved");
assert.match(admin, /reviewed_by:session\.user\.id/, "administrator uploads must record the uploader as reviewer");
assert.match(admin, /asyut-directory-media/, "administrator uploads must use the private directory media bucket");
assert.match(adminHtml, /id="mediaAdminUploadForm"/, "admin page must contain the image upload form");
assert.match(adminHtml, /id="dirAdminMediaPanel"/, "admin page must retain the legacy review queue");
assert.ok(adminHtml.includes('src="./directory-media-admin.js?v=20261125-review-pagination-2"'),
  "admin page must load the media administration module");

console.log("Admin-only company, project and media management contracts passed.");
