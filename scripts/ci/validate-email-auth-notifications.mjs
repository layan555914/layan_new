import fs from "node:fs";
import assert from "node:assert/strict";

const read = (path) => fs.readFileSync(path, "utf8");
const client = read("gubabase.js");
const app = read("app.js");
const marketplace = read("marketplace.js");
const admin = read("admin.js");
const directoryAdmin = read("directory-admin.js");
const edge = read("supabase/functions/email-notifications/index.ts");
const migration = read("supabase/migrations/20261116193000_email_notification_subscriptions.sql");
const dailyDigestMigration = read("supabase/migrations/20261216120000_daily_11pm_property_digest.sql");
const template = read("supabase/email-templates/magic-link.html");
const unsubscribe = read("email-unsubscribe.html");
const config = read("supabase/config.toml");

assert.match(client, /function readStoredSession\(/, "Auth must restore the saved browser session on app startup");
assert.match(client, /localStorage\.getItem\(SESSION_KEY\)/, "Auth sessions must be restored from persistent browser storage");
assert.match(client, /localStorage\.setItem\(SESSION_KEY, serialized\)/, "successful OTP and refreshed sessions must be persisted");
assert.match(client, /fromLegacyTabStorage/, "existing tab-only sessions must migrate to persistent storage");
assert.match(client, /saveSession\(session\)/, "verified user refreshes must use the shared persistent session writer");
assert.match(client, /async function requestEmailOtp\(/, "shared Auth client must request email OTPs");
assert.match(client, /create_user: options\.shouldCreateUser === true/, "normal sign-in must not create a new user by default");
assert.match(client, /async function verifyEmailOtp\(/, "shared Auth client must verify six-digit email OTPs");
assert.match(client, /async function syncEmailNotificationSubscription\(/, "shared Auth client must sync email subscription preferences");
assert.match(client, /async function updateUserMetadata\(/, "profile data must be saved separately after account creation");
assert.match(client, /function markNewAccountProfilePending\(/, "only new OTP signups should be marked for optional profile completion");
assert.doesNotMatch(client, /payload\.data\s*=/, "OTP signup must not send profile metadata");

assert.match(app, /authOtpCodeField/, "main platform dialog must include the OTP verification field");
assert.match(app, /requestEmailOtp\(email, options\)/, "main platform dialog must call shared OTP");
assert.match(app, /shouldCreateUser: mode === "signup"/, "main signup must create an account with email OTP only");
assert.doesNotMatch(app, /authFullName|authPhone|authTerms|authEmailAnnouncements|authAccountType/, "main account creation must not request extra fields");
assert.match(app, /api\.syncEmailNotificationSubscription/, "main platform must sync email preferences after authentication");
assert.doesNotMatch(app, /authPassword|authShowPassword|forgotPasswordBtn|resendConfirmationBtn|كلمة المرور القديمة/, "public main-platform auth must not expose password login or recovery");
assert.doesNotMatch(marketplace, /elements\.password|كلمة المرور القديمة|forgotPassword|signIn\(email/, "services marketplace must not expose password login or recovery");
const marketplaceHtml = read("marketplace.html");
assert.doesNotMatch(marketplaceHtml, /name="password"|type="password"|استعادة كلمة المرور القديمة/, "services marketplace HTML must be email OTP only");

assert.match(marketplace, /requestEmailOtp\(email,options\)/, "services marketplace must use OTP login");
assert.match(marketplace, /verifyEmailOtp\(pendingMarketplaceOtp\.email/, "services marketplace must verify OTP");
assert.match(marketplace, /shouldCreateUser:authMode==="signup"/, "marketplace signup must create an account with email OTP only");
assert.match(marketplace, /syncEmailNotificationSubscription/, "services marketplace must preserve existing preference synchronization");
assert.doesNotMatch(marketplaceHtml, /marketplaceEmailOptIn|type="password"|name="password"/, "marketplace auth must not request extra fields");
const accountProfile = read("account-profile.js");
assert.match(accountProfile, /استكمل بيانات حسابك/, "profile reminder must be separate from signup");
assert.match(accountProfile, /NEW_ACCOUNT_KEY_PREFIX/, "profile reminder must target only accounts created through the new OTP signup");
assert.match(accountProfile, /Legacy users are intentionally left undisturbed/, "legacy accounts must not be interrupted by the new profile reminder");
assert.ok(accountProfile.includes("REMIND_AGAIN_AFTER_MS = 7 * 24 * 60 * 60 * 1000"), "profile reminder must be periodic");

assert.match(template, /\{\{ \.Token \}\}/, "Magic Link template must render the six-digit OTP");
assert.doesNotMatch(template, /\{\{ \.ConfirmationURL \}\}/, "OTP template must not expose a link-only confirmation URL");

assert.match(edge, /SUPPORTED_RECORD_TYPES/, "email function must enforce an explicit record-type allowlist");
assert.ok(edge.includes("layannew-git-[a-z0-9-]+|layan-[a-z0-9-]+") && edge.includes("-mostafa-6511\\.vercel\\.app"), "email function must allow this project's Git-branch alias and canonical preview host");
assert.match(edge, /siteUrlForOrigin\(origin\)/, "preview email and unsubscribe links must stay on the originating preview host");
assert.match(admin, /tryEmailAnnouncement\("directory_entity_update"/, "approved directory profile updates must dispatch an email announcement");
assert.match(directoryAdmin, /tryEmailAnnouncement\(emailType, recordId\)/, "new directory records must dispatch email announcements");
for (const type of ["directory_entity", "directory_project", "directory_opportunity"]) {
  assert.ok(directoryAdmin.includes('"' + type + '"'), "directory publishing must dispatch " + type);
  assert.ok(edge.includes('"' + type + '"'), "email function must support " + type);
}
assert.match(edge, /user\.rpc\("layan_is_admin"\)/, "dispatch must be restricted to platform admins");
assert.match(edge, /RESEND_API_KEY/, "email provider key must be read only by the server function");
assert.match(edge, /async function dispatchDailyPropertyDigest/, "property email must be delivered through a daily digest");
assert.match(edge, /action === "daily_property_digest"/, "daily property digest must have a cron-only action");
assert.ok(edge.includes('timeZone: "Africa/Cairo"'), "daily digest must use Cairo local time");
assert.ok(edge.includes('.eq("is_enabled", true)'), "daily digest must require an enabled email preference");
assert.ok(edge.includes('.not("email_confirmed_at", "is", null)'), "daily digest must exclude unconfirmed email addresses");
assert.doesNotMatch(edge, /weekly_digest|dispatchWeeklyDigest/, "weekly report dispatch must be removed");
assert.ok(edge.includes("queued_for_daily_digest: true"), "single-property dispatch must not send an immediate email");
assert.ok(admin.includes('recordType === "property_offer"') && admin.includes("11 مساءً"), "admin approval must defer property emails to the daily digest");
assert.ok(dailyDigestMigration.includes("asyut-aqar-thursday-email-digest"), "migration must remove the weekly scheduled report");
assert.ok(dailyDigestMigration.includes("0 20,21 * * *"), "migration must schedule Cairo 23:00 through GMT slots");
assert.ok(dailyDigestMigration.includes("daily_property_digest"), "migration must invoke the daily property digest");

const senderResolver = edge.slice(edge.indexOf("function resolveEmailFrom"), edge.indexOf("async function reserveEmailSendSlot"));
assert.ok(senderResolver.includes("configured.match(/^([^<>]+?)\\s*<([^<>]+)>$/)"), "sender display-name parsing must handle Name <address>");
assert.ok(senderResolver.includes("/^[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]+$/"), "sender validation must use standard whitespace and dot escapes");
assert.doesNotMatch(senderResolver, /\\\\/g, "sender validation must not contain double-escaped regular-expression tokens");
assert.ok(edge.includes("const EMAIL_SEND_MIN_INTERVAL_MS = 150;"), "email requests must be spaced below the provider limit");
assert.ok(edge.includes("await reserveEmailSendSlot();"), "all email requests must use the shared per-runtime send gate");
assert.ok(edge.includes("response.status === 429"), "rate-limit responses must be detected");
assert.ok(edge.includes("const MAX_RATE_LIMIT_RETRIES = 3;"), "rate-limit retries must be bounded");
assert.ok(edge.includes('"Idempotency-Key": idempotencyKey'), "rate-limit retries must preserve provider idempotency");

assert.match(edge, /email_notification_deliveries/, "email dispatch must keep an idempotent delivery ledger");
assert.match(edge, /unsubscribe_token/, "every subscription must support self-service unsubscribe");
assert.ok(edge.includes('const enabled = action === "set_subscription"\n        ? body?.enabled === true\n        : true;'), "newly confirmed accounts must be subscribed by default");
assert.match(edge, /if \(action === "sync_subscription" && existing\)/, "existing subscription state, including an unsubscribe, must be preserved");
assert.match(edge, /status", "available"/, "property announcement must re-check published status");
assert.match(edge, /status", "approved"/, "service announcement must re-check approved status");
assert.match(edge, /status", "active"/, "commercial announcement must re-check active status");

for (const type of ["property_offer", "marketplace_listing", "company_profile", "company_ad", "supplier_ad", "directory_entity_update"]) {
  assert.ok(admin.includes('tryEmailAnnouncement("' + type + '"'), "admin approval flow must dispatch " + type);
}
assert.match(migration, /enable row level security/gi, "notification tables must have RLS enabled");
assert.match(migration, /revoke all on table public\.email_notification_subscriptions from anon, authenticated/, "subscription rows must not be exposed to browser roles");
assert.match(migration, /unique \(source_table, source_id, recipient_user_id\)/, "delivery ledger must prevent duplicate notifications");
assert.match(unsubscribe, /functions\/v1\/email-notifications/, "unsubscribe page must call the server function");
assert.match(config, /\[functions\.email-notifications\][\s\S]*verify_jwt = false/, "the function must handle its own authentication for the public unsubscribe endpoint");

console.log("Email OTP and notification contract validation passed.");
