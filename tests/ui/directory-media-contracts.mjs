import assert from "node:assert/strict";
import fs from "node:fs";

const mediaMigration = fs.readFileSync("supabase/migrations/20261123212148_secure_directory_media.sql", "utf8");
const adminOnlyMigration = fs.readFileSync("supabase/migrations/20261201080000_admin_only_company_directory_management.sql", "utf8");
const media = fs.readFileSync("directory-media.js", "utf8");
const adminMedia = fs.readFileSync("directory-media-admin.js", "utf8");
const company = fs.readFileSync("company-profile.js", "utf8");
const companyBridge = fs.readFileSync("assets/theme/companies-directory-bridge.css", "utf8");
const companyHtml = fs.readFileSync("company.html", "utf8");
const companiesHtml = fs.readFileSync("companies.html", "utf8");
const companiesJs = fs.readFileSync("companies.js", "utf8");
const dashboard = fs.readFileSync("company-dashboard.js", "utf8");
const dashboardHtml = fs.readFileSync("company-dashboard.html", "utf8");
const adminHtml = fs.readFileSync("directory-admin.html", "utf8");
const directoryAdmin = fs.readFileSync("directory-admin.js", "utf8");
const myListings = fs.readFileSync("my-listings.js", "utf8");
const myListingsHtml = fs.readFileSync("my-listings.html", "utf8");
const workflow = fs.readFileSync(".github/workflows/validate-static.yml", "utf8");

assert.match(mediaMigration, /VALUES\s*\(\s*'asyut-directory-media',\s*'asyut-directory-media',\s*false/s,
  "directory media bucket must remain private");
assert.match(mediaMigration, /CREATE POLICY directory_media_public_approved_read[\s\S]*status = 'approved'[\s\S]*public_visible = true[\s\S]*verification_status = 'published'/,
  "public metadata reads must require approval and published records");
assert.match(mediaMigration, /CREATE POLICY directory_media_storage_review_read[\s\S]*m\.status = 'approved'/,
  "public storage reads must require approved metadata");

assert.match(adminOnlyMigration, /DROP POLICY IF EXISTS company_profiles_owner_submit/);
assert.match(adminOnlyMigration, /DROP POLICY IF EXISTS company_profiles_update_scope/);
assert.match(adminOnlyMigration, /CREATE POLICY company_profiles_admin_insert[\s\S]*private\.layan_is_admin\(\)/);
assert.match(adminOnlyMigration, /CREATE POLICY company_profiles_admin_update[\s\S]*private\.layan_is_admin\(\)/);
assert.match(adminOnlyMigration, /DROP POLICY IF EXISTS company_claim_requests_insert_own_pending/);
assert.match(adminOnlyMigration, /REVOKE INSERT ON public\.company_claim_requests FROM anon, authenticated/);
for (const policy of [
  "directory_media_owner_read",
  "directory_media_verified_manager_insert",
  "directory_media_owner_pending_update",
  "directory_media_owner_pending_delete",
  "directory_media_storage_verified_upload",
  "directory_media_storage_owner_read",
  "directory_media_storage_owner_pending_delete"
]) assert.ok(adminOnlyMigration.includes("DROP POLICY IF EXISTS " + policy), "must remove old owner policy " + policy);
assert.match(adminOnlyMigration, /CREATE POLICY directory_media_admin_insert[\s\S]*private\.layan_is_admin\(\)/);
assert.match(adminOnlyMigration, /CREATE POLICY directory_media_storage_admin_upload[\s\S]*private\.layan_is_admin\(\)/);
assert.match(adminOnlyMigration, /DROP POLICY IF EXISTS marketplace_listing_provider_links_verified_manager_insert/);
assert.match(adminOnlyMigration, /DROP POLICY IF EXISTS marketplace_listing_provider_links_owner_delete/);
assert.match(adminOnlyMigration, /CREATE POLICY marketplace_listing_provider_links_admin_insert[\s\S]*private\.layan_is_admin\(\)/);
assert.match(adminOnlyMigration, /CREATE POLICY marketplace_listing_provider_links_admin_delete[\s\S]*private\.layan_is_admin\(\)/);
for (const fn of [
  "company_entity_profile_update_direct",
  "company_entity_profile_update_submit",
  "company_entity_manager_invite",
  "company_entity_manager_revoke",
  "company_profile_update_direct",
  "company_profile_sensitive_update_submit",
  "company_profile_manager_invite",
  "company_profile_manager_revoke",
  "company_project_request_submit",
  "company_project_unit_request_submit"
]) assert.ok(adminOnlyMigration.includes("REVOKE ALL ON FUNCTION") && adminOnlyMigration.includes(fn), "must revoke self-service function " + fn);

assert.match(media, /async function mountManager\(options\)/);
assert.match(media, /adminMode = options\?\.adminMode === true/);
assert.match(media, /rpc\/layan_is_admin/);
assert.match(media, /mountAdmin: options => mountManager\(\{ \.\.\.options, adminMode:true \}\)/);
assert.match(media, /10 \* 1024 \* 1024/, "uploader must enforce the 10 MB image limit");
assert.match(media, /const visibilityFilter = adminMode \? "" : "&public_visible=eq\.true&verification_status=eq\.published"/,
  "admin uploader must be able to select linked draft projects while public manager views stay published-only");
assert.match(media, /directory_media_assets/, "uploader must create media metadata");
const uploadBlock = media.slice(media.indexOf("for (const file of files) {"));
assert.ok(uploadBlock.indexOf('request("/rest/v1/directory_media_assets"') < uploadBlock.indexOf('fetch(base + "/storage/v1/object/" + bucket'),
  "pending metadata must be created before storage upload");
assert.match(media, /directory_media_assets\?storage_path=eq\./, "failed uploads must clean up metadata");
assert.match(media, /status:"eq\.approved"/, "public gallery must request approved media only");
assert.match(adminMedia, /async function mountAdminUploader/);
assert.match(adminMedia, /window\.AsyutDirectoryMedia\?\.mountAdmin/);
assert.match(adminMedia, /rpc\/layan_is_admin/);
assert.match(adminMedia, /asyut-directory-admin-ready/);
assert.match(adminHtml, /id="mediaAdminUploadEntity"/);
assert.match(adminHtml, /id="mediaAdminUploaderRoot"/);
assert.match(adminHtml, /directory-media\.js\?v=20261201-admin-upload-1/);

assert.match(company, /AsyutDirectoryMedia\.renderGallery/, "public company profile must render approved media");
assert.match(company, /تواصل مع إدارة أسيوط عقار/, "public company profile must retain the administration contact button");
assert.match(companyBridge, /\.company-admin-contact-actions/,
  "the public administration contact action must retain responsive styling");
assert.doesNotMatch(company, /استلم ملفك|إدارة الملف بواسطة إدارة أسيوط عقار/,
  "public profile must not show internal administration instructions");
assert.doesNotMatch(companiesHtml, /لإضافة بيانات شركة أو تحديث ملف منشور/,
  "public directory must not expose internal admin instructions");
assert.match(adminHtml, /id="dirAdminOtpField" hidden/,
  "directory admin login must use an OTP field");
assert.match(adminHtml, /id="dirAdminOtpCode"[^>]*maxlength="6"/,
  "directory admin login must accept only a six-digit email code");
assert.doesNotMatch(adminHtml, /type="password"|dirAdminPassword/,
  "directory admin must not expose password login");
assert.match(directoryAdmin, /requestEmailOtp\(cleanEmail, \{ shouldCreateUser: false \}\)/,
  "directory admin login must request an OTP without creating an account");
assert.match(directoryAdmin, /verifyEmailOtp\(cleanEmail, cleanCode\)/,
  "directory admin login must verify the six-digit email code");
assert.doesNotMatch(directoryAdmin, /auth\.signIn\(/,
  "directory admin must not use password sign-in");

assert.match(adminHtml, /id="dirAdminPanel" hidden/,
  "administration-only upload and review tools must stay hidden until admin access is confirmed");
assert.match(adminHtml, /تنبيه إداري: إدارة أسماء وملفات الشركات/,
  "the internal company management policy note must exist only in the protected admin panel");
assert.doesNotMatch(company + companiesHtml, /تنبيه إداري: إدارة أسماء وملفات الشركات/,
  "internal administration policy text must not appear on public company pages");
assert.doesNotMatch(company, /companyClaimOpen|companyClaimDialog|companyClaimForm|mountManagerEditor|mountApprovedCompanyEditor/,
  "public profile must not offer claims or self-service editors");
assert.doesNotMatch(company, /AsyutDirectoryMedia\.mountManager/, "company profile must not mount owner media tools");
assert.match(companyHtml, /company-profile\.js\?v=20261201-admin-managed-files-1/);
assert.doesNotMatch(companiesJs, /companyRegister|layan_submit_company_profile|company_profile_update_direct/,
  "company listing script must not retain public self-registration or owner-edit entry points");
assert.doesNotMatch(companiesHtml, /companyRegisterOpen|companyRegisterDialog|companyRegisterForm|أضف شركتك|إضافة شركة جديدة/,
  "public company directory must not expose a registration form");
assert.doesNotMatch(companiesJs, /setTimeout\(open,300\)/, "legacy query parameters must not reopen the registration form");
assert.match(dashboard, /تواصل مع إدارة أسيوط عقار/);
assert.doesNotMatch(myListings, /layan_company_owner_profile|company_entity_managers|marketplace_listing_provider_links|link-provider/);
assert.match(myListings, /layan_owner_update_service/);
assert.match(myListings, /layan_owner_update_offer/);
assert.doesNotMatch(myListingsHtml, /myCompanyRequestsGrid|طلبات ملفات الشركات/);
assert.match(dashboard, /تواصل مع إدارة أسيوط عقار/);
assert.doesNotMatch(dashboard, /company_profile_manager_invite|company_entity_manager_invite|company_project_request_submit/);
assert.doesNotMatch(dashboardHtml, /company-project-management\.js|company-project-units\.js/);
assert.ok(workflow.includes("tests/ui/directory-media-contracts.mjs"), "static workflow must run admin-only media contracts");

console.log("Admin-only company/service profile, private media upload, and public contact contracts passed.");
