import fs from "node:fs";
import assert from "node:assert/strict";

const read = (path) => fs.readFileSync(path, "utf8");
const page = read("service-requests.html");
const form = read("service-requests.js");
const adminPage = read("admin.html");
const admin = read("admin-service-matching.js");
const intake = read("supabase/functions/service-matching-intake/index.ts");
const migration = read("supabase/migrations/20261129180000_private_service_matching_intake.sql");
const boardMigration = read("supabase/migrations/20261130120000_anonymized_service_request_board.sql");
const boardPage = read("service-requests-board.html");
const boardScript = read("service-requests-board.js");
const assertions = read("tests/db/current-state-schema.assertions.sql");
const marketplace = read("marketplace.html");
const sitemap = read("sitemap.xml");

assert.match(page, /<form[^>]+id="serviceRequestForm"[^>]+data-intake-enabled="true"/,
  "Customer intake may be enabled only for the reviewed preview after its isolated backend is ready.");
assert.doesNotMatch(page, /<button[^>]+type="submit"[^>]+disabled/,
  "The reviewed preview submit button must be enabled.");
assert.match(form, /form\.dataset\.intakeEnabled !== "true"/,
  "The form must fail closed unless explicitly enabled.");
assert.match(page, /\.service-honeypot\{[^}]*clip-path:inset\(50%\)/,
  "The preview honeypot must be visually hidden without adding off-screen page width.");
assert.doesNotMatch(page, /\.service-honeypot\{[^}]*left:-10000px/,
  "Do not hide the honeypot with a large negative offset that creates desktop horizontal scrolling.");
assert.match(form, /event\.preventDefault\(\)/,
  "The form must intercept submission before calling the private intake endpoint.");
assert.match(form, /service-matching-intake/,
  "Enabled requests must be sent through the private service-matching intake function.");
assert.match(page, /<option value="whatsapp">واتساب \(مفضل\)<\/option>/,
  "WhatsApp should be the default follow-up method, while phone remains selectable.");
assert.match(admin, /إرسال أول 8 من|إرسال ملخص/,
  "Admins should be able to prepare a WhatsApp message with saved offers.");
const shareBlock = admin.slice(admin.indexOf("const offerSummary="), admin.indexOf("const canWhatsApp="));
assert.doesNotMatch(shareBlock, /provider_contact_private|referral_terms/,
  "Customer-facing WhatsApp summaries must not expose private provider contacts or referral terms.");
assert.match(admin, /r\.contact_preference==="phone"/,
  "The admin contact action must respect customers who prefer a phone call.");
assert.match(page, /الطلب خاص وليس إعلانًا عامًا، ولا يظهر للزوار/,
  "Customers must be told that service requests are private and are not public listings.");
assert.match(page, /لن نشارك بيانات التواصل مع أي جهة إلا بعد موافقتك المنفصلة/,
  "The page must explain that direct customer contact is not shared without separate approval.");
assert.match(page, /name="public_board_consent"/,
  "Public-board publication must be a separate, optional consent from private follow-up contact.");
assert.match(form, /public_board_consent: values\.get\("public_board_consent"\) === "true"/,
  "The optional public-board consent must be passed explicitly to the private intake.");
assert.match(intake, /public_board_consent:p\.public_board_consent===true/,
  "The intake edge function must persist only an explicit public-board opt-in.");

assert.match(boardMigration, /public_board_consent boolean NOT NULL DEFAULT false/,
  "Public board consent must default to private unless the customer opts in.");
assert.match(boardMigration, /public\.layan_public_service_request_board/,
  "The public board must use a restricted RPC that returns only sanitized fields.");
assert.match(boardMigration, /private\.layan_is_admin\(\)/,
  "Only admins may publish or hide a customer summary.");
assert.match(boardPage, /service-requests-board\.js/,
  "The public board page must load its dedicated script.");
assert.match(boardScript, /public_summary/,
  "The public board must render only the admin-written sanitized summary.");
assert.match(sitemap, /<loc>https:\/\/www\.asyutq\.com\/service-requests\.html<\/loc>/,
  "The public service request page must be discoverable in the sitemap.");
assert.match(marketplace, /href="\.\/service-requests\.html"[^>]*>اطلب خدمة أو شركة/,
  "The service request page must be reachable from the marketplace hero.");
assert.match(adminPage, /data-view="service-matching"/,
  "The service matching admin view must be wired into the admin navigation.");
assert.match(adminPage, /admin-service-matching\.js/,
  "The service matching admin script must be loaded.");
assert.match(admin, /\/rest\/v1\/directory_entities\?select=id,name_ar,entity_type,service_category/,
  "Existing directory profiles must load through the authenticated Supabase REST path.");
assert.match(admin, /p_provider_entity_id:v\.provider_entity_id\|\|null/,
  "The selected existing directory profile ID must be included when saving an offer.");
assert.match(admin, /window\.AsyutAdmin\?\.request/,
  "Admin operations must use the established admin session wrapper.");

assert.match(intake, /cf-connecting-ip/,
  "The intake rate-limit fingerprint must use the trusted Cloudflare client IP.");
assert.doesNotMatch(intake, /req\.headers\.get\(["\x27](?:x-forwarded-for|user-agent)["\x27]\)/i,
  "Do not fall back to caller-controlled forwarding or user-agent headers.");
assert.match(intake, /total>20000/,
  "The intake function must enforce the request body limit on received bytes.");
assert.match(intake, /if\(!fp\) return json\([\s\S]{0,140}503/,
  "The rate-limit fingerprint must fail closed when trusted client IP is missing.");

assert.match(migration, /CREATE TABLE IF NOT EXISTS private\.service_matching_requests/,
  "Private customer request table must exist.");
assert.match(migration, /CREATE TABLE IF NOT EXISTS private\.service_matching_offers/,
  "Private offer table must exist.");
assert.match(migration, /ALTER TABLE private\.service_matching_requests ENABLE ROW LEVEL SECURITY/,
  "Customer requests must have RLS enabled.");
assert.match(migration, /ALTER TABLE private\.service_matching_offers ENABLE ROW LEVEL SECURITY/,
  "Offers must have RLS enabled.");
assert.match(migration, /provider_entity_id uuid REFERENCES public\.directory_entities\(id\) ON DELETE SET NULL/,
  "Offers should link to an existing directory profile without creating duplicates.");
assert.match(migration, /private\.layan_is_admin\(\)/,
  "Admin RPCs must authorize on the database server.");
assert.match(assertions, /Service-matching offers must reuse existing directory profiles/,
  "The database rehearsal must assert the existing-directory foreign key.");
assert.match(assertions, /public\.layan_admin_add_service_matching_offer\(uuid,text,text,text,numeric,numeric,text,text,text,text,text,uuid\)/,
  "Database permission tests must match the directory-linked offer RPC signature.");

console.log("PASS: private service matching intake, preview gate, existing directory reuse, admin wiring and fail-closed IP contracts.");
