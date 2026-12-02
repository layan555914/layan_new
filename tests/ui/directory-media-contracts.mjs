import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/20261123212148_secure_directory_media.sql", "utf8");
const media = fs.readFileSync("directory-media.js", "utf8");
const admin = fs.readFileSync("directory-media-admin.js", "utf8");
const company = fs.readFileSync("company-profile.js", "utf8");
const project = fs.readFileSync("project.js", "utf8");
const companyHtml = fs.readFileSync("company.html", "utf8");
const projectHtml = fs.readFileSync("project.html", "utf8");
const adminHtml = fs.readFileSync("directory-admin.html", "utf8");
const directoryAdmin = fs.readFileSync("directory-admin.js", "utf8");
const workflow = fs.readFileSync(".github/workflows/validate-static.yml", "utf8");
const adminOnly = fs.readFileSync("supabase/migrations/20261201140000_admin_only_company_directory_management.sql", "utf8");
const companiesHtml = fs.readFileSync("companies.html", "utf8");
const companiesJs = fs.readFileSync("companies.js", "utf8");
const companyDashboardHtml = fs.readFileSync("company-dashboard.html", "utf8");
const myListingsHtml = fs.readFileSync("my-listings.html", "utf8");
const adminUpload = fs.readFileSync("directory-media-upload-admin.js", "utf8");

assert.match(migration, /VALUES\s*\(\s*'asyut-directory-media',\s*'asyut-directory-media',\s*false/s,
  "directory media bucket must remain private");
assert.match(migration, /CREATE POLICY directory_media_public_approved_read[\s\S]*status = 'approved'[\s\S]*public_visible = true[\s\S]*verification_status = 'published'/,
  "public metadata reads must require approval and published records");
assert.match(migration, /CREATE POLICY directory_media_storage_review_read[\s\S]*m\.status = 'approved'/,
  "public storage reads must require approved metadata");
assert.match(media, /10 \* 1024 \* 1024/, "uploader must enforce the 10 MB image limit");
assert.match(media, /directory_media_assets/, "uploader must create metadata records");
const uploadBlock = media.slice(media.indexOf("for (const file of files) {"));
assert.ok(
  uploadBlock.indexOf('request("/rest/v1/directory_media_assets"') < uploadBlock.indexOf('fetch(base + "/storage/v1/object/" + bucket'),
  "pending metadata must be created before storage upload so failed metadata cannot orphan an object"
);
assert.match(media, /directory_media_assets\?storage_path=eq\./,
  "failed storage uploads must remove their pending metadata row");
assert.match(media, /storage\/v1\/object\/sign/, "public gallery must use signed URLs for private storage");
assert.match(media, /status:"eq\.approved"/, "public gallery must request approved media only");
assert.ok(!media.includes('<option value=\\"entity_cover\\">'), "upload form must not offer a cover until cover rendering exists");
assert.ok(media.includes('root.querySelector(".company-gallery")'), "approved company media must reuse the existing gallery");
assert.ok(media.includes("existingGallery.appendChild(image)"), "approved company media must merge into the existing gallery");
assert.ok(media.includes("async function cleanupPendingUpload"), "failed uploads must share one cleanup path");
assert.ok(media.includes('method:"DELETE"'), "failed uploads must attempt to remove the storage object");
assert.ok(media.includes("Keeping pending media metadata so the object remains traceable"), "metadata must remain when storage cleanup cannot be confirmed");
assert.match(media, /relation_type=in\.\(developer,land_owner\)/, "project uploads must be restricted to developer/land-owner relationships");
assert.match(admin, /rpc\/layan_is_admin/, "moderation page must verify admin authorization");
assert.match(admin, /status:nextStatus/, "moderation must record approval or rejection");
assert.ok(admin.includes("&offset="), "review queue must support paginated offsets");
assert.ok(admin.includes("mediaAdminLoadMore"), "review queue must expose a load-more control");
assert.ok(admin.includes("pendingOffset = Math.max(0, pendingOffset - 1)"), "review actions must keep the offset aligned");
assert.match(admin, /reviewed_by:session\.user\.id/, "moderation must record the reviewing administrator");
assert.doesNotMatch(company, /mountManagerEditor\(\);|mountApprovedCompanyEditor\(c\);/, "company profile must not invoke self-service profile editors");
assert.doesNotMatch(company, /public_gallery_urls:gallery/, "managers must not bypass moderation with direct public image URLs");
assert.match(company, /AsyutDirectoryMedia\.renderGallery/, "company profile must show approved media");
assert.match(company, /adminContactUrl=.*c\.company_name/, "legacy company profiles must offer contact with platform administration");
assert.match(company, /ملف تعريفي منشور في دليل أسيوط عقار/, "legacy company profiles must use the admin-managed profile wording");

assert.doesNotMatch(company, /mountManagerEditor|mountApprovedCompanyEditor|companyManagerDirectForm|companyManagerReviewForm|companyManagerInviteForm|companyClaimForm|company_entity_profile_update_direct|company_profile_update_direct|company_entity_manager_invite|company_profile_manager_invite/, "company page must not contain legacy self-service management code");
assert.ok(company.includes("تواصل مع الإدارة"), "public company and service profiles must show the concise administration contact label");
assert.match(project, /AsyutDirectoryMedia\.renderGallery/, "project profile must show approved media");
assert.match(companyHtml, /directory-media\.js/, "company page must load directory media client");
assert.ok(companyHtml.includes("company-profile.js?v=20261202-admin-only-company-profile-contact-2"), "company page must bust cache for the latest profile contact button");
const marketplaceHtml = fs.readFileSync("marketplace.html", "utf8");
const marketplaceJs = fs.readFileSync("marketplace.js", "utf8");
const directoryAdminHtml = fs.readFileSync("directory-admin.html", "utf8");
const directoryAdminJs = fs.readFileSync("directory-admin.js", "utf8");
assert.doesNotMatch(marketplaceHtml, /provider_entity_id|marketplaceProviderProfileField/, "customers must not select or submit a provider profile link");
assert.doesNotMatch(marketplaceJs, /api\("marketplace_listing_provider_links",\s*\{\s*method:\s*"POST"/, "customer service ad submission must not create provider profile links");
assert.ok(directoryAdminHtml.includes('id="dirAdminProviderLinkForm"'), "directory admin must expose provider profile linking controls");
assert.ok(directoryAdminHtml.includes('id="dirAdminProviderLinksList"'), "directory admin must list current provider profile links");
assert.match(directoryAdminJs, /loadProviderLinkManager/ , "directory admin must load service listing provider links");
assert.ok(directoryAdminJs.includes('method: "DELETE"'), "directory admin must be able to remove provider profile links");
assert.ok(directoryAdminJs.includes('method: "POST"'), "directory admin must be able to add provider profile links");
assert.match(projectHtml, /directory-media\.js/, "project page must load directory media client");
assert.match(adminHtml, /id="dirAdminMediaPanel"/, "media review must live inside the existing directory admin panel");
assert.ok(adminHtml.includes('src="./directory-media-admin.js?v=20261125-review-pagination-2"'), "existing directory admin page must load the media review module");
assert.ok(adminHtml.includes("mediaAdminLoadMore"), "embedded admin screen must expose pagination");
assert.ok(adminHtml.includes("dirAdminUploadForm"), "admin directory page must expose the admin-only upload form");
assert.ok(adminHtml.includes("directory-media-upload-admin.js"), "admin directory page must load the upload controller");
assert.ok(adminHtml.includes("dirAdminEntityCreateForm"), "admin directory must allow admins to add company and service files");
assert.ok(adminHtml.includes("dirAdminProjectCreateForm"), "admin directory must allow admins to add projects");
assert.ok(directoryAdminJs.includes('api("/rest/v1/directory_entities"'), "new company/service records must be created through the admin-authenticated API");
assert.ok(directoryAdminJs.includes('api("/rest/v1/directory_projects"'), "new projects must be created through the admin-authenticated API");
assert.ok(directoryAdminJs.includes('api("/rest/v1/directory_project_entities"'), "new projects must be linked to their company by an admin");
assert.ok(directoryAdminJs.includes('public_logo_url: safeUrl(form.get("public_logo_url"))'), "admin must set a company logo URL");
assert.ok(directoryAdminJs.includes('public_services: String(form.get("public_services") || "")'), "admin must set the company services");
assert.ok(directoryAdminJs.includes('public_coverage_areas: String(form.get("public_coverage_areas") || "")'), "admin must set company coverage areas");
assert.ok(directoryAdminJs.includes('verification_status: "draft"') && directoryAdminJs.includes('public_visible: false'), "new company and project records must start as unpublished drafts");
assert.match(adminUpload, /rpc\/layan_is_admin/, "admin uploader must verify admin authorization");
assert.match(adminUpload, /status:"approved"/, "admin-uploaded images must be marked approved");
assert.match(adminUpload, /reviewed_by:current\.user\.id/, "admin-uploaded images must record the reviewer");
assert.match(adminUpload, /storage\/v1\/object\//, "admin uploader must store image objects in the private bucket");
assert.match(adminUpload, /kind === "project_gallery"/, "admin uploader must support project galleries");
assert.match(adminOnly, /GRANT INSERT ON TABLE public\.directory_media_assets TO authenticated/i,
  "authenticated table INSERT must be granted so the admin uploader can persist metadata; RLS remains the authorization gate");
assert.match(adminOnly, /CREATE POLICY directory_media_admin_insert/i);
assert.match(adminOnly, /CREATE POLICY directory_media_storage_admin_insert/i);
assert.doesNotMatch(adminHtml, /mediaAdminLoginPanel|mediaAdminLogin/, "media review must not add a second login form");
assert.ok(directoryAdmin.includes("asyut-directory-admin-ready"), "media review must wait for existing admin authorization");
assert.ok(admin.includes("asyut-directory-admin-ready"), "media review controller must reuse existing admin session");
assert.ok(!admin.includes("auth.signIn"), "media review controller must not create a second sign-in flow");
assert.ok(workflow.includes("tests/ui/directory-media-contracts.mjs"), "static workflow must run media contracts");
assert.ok(adminOnly.includes("drop policy if exists directory_media_owner_pending_delete on public.directory_media_assets"), "migration must remove owner delete access");
assert.ok(adminOnly.includes("drop policy if exists directory_media_owner_pending_update on public.directory_media_assets"), "migration must remove owner update access");
assert.ok(adminOnly.includes("drop policy if exists directory_media_owner_read on public.directory_media_assets"), "migration must remove owner read access");
assert.ok(adminOnly.includes("drop policy if exists directory_media_verified_manager_insert on public.directory_media_assets"), "migration must remove representative upload access");
assert.ok(adminOnly.includes("drop policy if exists directory_media_storage_verified_upload on storage.objects"), "migration must remove representative storage upload access");
assert.ok(adminOnly.includes("revoke execute on function public.company_project_request_submit("), "migration must revoke project self-submission RPC");
assert.ok(adminOnly.includes("revoke execute on function public.company_project_unit_request_submit("), "migration must revoke unit self-submission RPC");
assert.ok(adminOnly.includes("revoke execute on function public.layan_submit_company_profile(jsonb) from public, anon, authenticated"), "migration must revoke profile submission from PUBLIC and client roles");
assert.doesNotMatch(companiesHtml, /companyRegisterForm|companyRegisterDialog|companyRegisterOpen/, "public companies page must not offer self-registration or editing");
assert.ok(!companiesHtml.includes("company-join") && !companiesHtml.includes("تواصل مع الإدارة") && !companiesHtml.includes("wa.me/201007044265"), "company listing page must not show an administration-contact CTA");
assert.ok(company.includes("تواصل مع الإدارة"), "each company and service-provider profile must show the administration contact button");
assert.ok(company.includes("wa.me/201007044265"), "company profile administration button must use the platform contact channel");
assert.ok(!companiesJs.includes('form?.addEventListener("submit"'), "companies page must not submit owner profile edits");
assert.ok(!companyDashboardHtml.includes("company-dashboard.js") && !companyDashboardHtml.includes("company-project-management.js") && !companyDashboardHtml.includes("company-project-units.js"), "legacy company workspace must not load self-service tools");
assert.match(companyDashboardHtml, /إدارة ملفات الشركات من خلال إدارة أسيوط عقار/, "legacy company workspace must explain that profile management is admin-only");
assert.match(companyDashboardHtml, /تواصل مع إدارة أسيوط عقار/, "legacy company workspace must provide a direct administration contact");
assert.match(myListingsHtml, /my-listings-company-note/, "customer listings page must explain that company profiles are managed by the platform administration");
assert.match(myListingsHtml, /إضافة وتحديث ملفات الشركات والأنشطة والمشروعات تتم من خلال إدارة أسيوط عقار فقط/, "customer listings page must explain the admin-only company profile workflow");
assert.doesNotMatch(adminHtml, /id="dirAdminPassword"|type="password"/, "directory admin must not expose a password login fallback");
assert.doesNotMatch(directoryAdmin, /auth\.signIn|dirAdminPassword/, "directory admin must reuse the existing email OTP session");
assert.match(adminHtml, /admin\.html/, "directory admin must direct unauthenticated administrators to the OTP login page");
assert.match(adminOnly, /private\.layan_is_admin\(\)/, "directory management policies must use the administrator predicate");
assert.match(adminOnly, /CREATE POLICY directory_change_log_admin_insert/i, "administrator edits must be auditable");


console.log("Directory media upload, review, private storage, and public gallery contracts passed.");