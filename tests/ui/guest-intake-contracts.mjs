#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
const [migration, boardMigration, autoPublishMigration, consentMigration, buildingMigration, edge, client, app, buyer, offers, index, requests, buyerBoard, buyerBoardClient, admin, adminBoard, adminHtml, config, sw, serviceMigration, marketplaceScript, adminGuestCss, listingForm] = await Promise.all([
  read("supabase/migrations/20261123130000_secure_guest_intake.sql"),
  read("supabase/migrations/20261129205655_public_buyer_requests_board.sql"),
  read("supabase/migrations/20261130130000_auto_publish_private_buyer_requests.sql"),
  read("supabase/migrations/20261201235900_require_buyer_publication_consent.sql"),
  read("supabase/migrations/20261203132000_building_property_details.sql"),
  read("supabase/functions/guest-intake/index.ts"),
  read("gubabase.js"),
  read("app.js"),
  read("buyer.js"),
  read("offers.html"),
  read("index.html"),
  read("requests.html"),
  read("buyer-requests.html"),
  read("buyer-requests.js"),
  read("admin-guest-intake.js"),
  read("admin-buyer-board.js"),
  read("admin.html"),
  read("supabase/config.toml"),
  read("sw.js"),
  read("supabase/migrations/20261207134900_guest_service_intake.sql"),
  read("marketplace.js"),
  read("admin-guest-intake.css"),
  read("listing-form.js"),
]);

assert.ok(edge.includes('["بيع", "إيجار", "تنازل", "استبدال"].includes(String(p.listing_purpose))'),
  "Guest property intake must accept sale, rental, assignment, and exchange purposes.");
assert.ok(edge.includes("exchangeWithoutDifference") && edge.includes("Number(p.total_price) === 0"),
  "Exchange property intake must allow an explicit zero cash difference.");
assert.ok(app.includes('offer.listing_purpose === "استبدال" && offer.total_price === 0'),
  "The browser submission handler must also allow an explicit zero cash difference.");
assert.ok(migration.includes("private.guest_property_submissions") && migration.includes("private.guest_buyer_requests"),
  "Guest property and buyer requests must be stored in separate private queues.");
assert.ok(migration.includes("VALUES ('asyut-guest-intake','asyut-guest-intake',false"),
  "Guest upload storage must remain private.");
assert.ok(migration.includes("GRANT EXECUTE ON FUNCTION public.layan_guest_submit_property") &&
  migration.includes("TO service_role") &&
  migration.includes("GRANT EXECUTE ON FUNCTION public.layan_guest_submit_buyer") &&
  !migration.includes("TO anon;"),
  "Only the trusted service role may submit guest requests.");
assert.ok(buildingMigration.includes("building_floors integer") &&
  buildingMigration.includes("building_units_count integer") &&
  buildingMigration.includes("building_available_units_count integer") &&
  buildingMigration.includes("layan_copy_guest_building_details_to_offer") &&
  buildingMigration.includes("building_available_units_count <= building_units_count") &&
  buildingMigration.includes("property_offers_building_details_type_check") &&
  edge.includes("buildingIntegersOk") &&
  edge.includes("buildingCountsConsistent") &&
  app.includes("building_available_units_count") &&
  offers.includes('id="buildingDetailsFields"') &&
  index.includes('id="buildingDetailsFields"'),
  "Building details must be stored additively, copied from private guest submissions only on owner publication, and validated.");
assert.ok(edge.includes('requestUrl.searchParams.get("action") === "upload-file"') &&
  edge.includes('service.storage.from(BUCKET).upload') &&
  edge.includes('p_kind: "upload"') &&
  edge.includes("req.body?.getReader()") &&
  edge.includes("totalBytes > maxSize") &&
  edge.includes("reader.cancel()"),
  "Guest files must be validated, streamed with a hard byte cap before buffering, and uploaded by the rate-limited Edge Function.");
const uploadRateLimitAt = edge.indexOf('p_kind: "upload"');
const uploadReaderAt = edge.indexOf("req.body?.getReader()");
assert.ok(uploadRateLimitAt >= 0 && uploadReaderAt > uploadRateLimitAt,
  "Guest upload rate limits must be checked before the request body is read.");
assert.ok(edge.includes("auth.getUser(token)") && edge.includes('role !== "owner"'),
  "Admin review must verify the caller session and restrict public listing to the owner.");
assert.ok(edge.includes('userClient.rpc("layan_admin_publish_guest_property_submission"') && edge.includes('userClient.rpc("layan_admin_review_guest_buyer_request"'),
  "Moderation RPCs must retain the authenticated owner/admin JWT rather than execute as service role.");
assert.ok(edge.includes('.select("image_urls")') && edge.includes("thisRequestWon") && edge.includes('remove(publicPaths)'),
  "A concurrent approval that reuses an already-published offer must clean up only its own unused public image uploads.");
assert.ok(edge.includes("createSignedUrl(path, 300)") && edge.includes("temporary_file_cleanup_pending"),
  "Admin file previews must be signed and temporary-file cleanup failures must be reported.");
assert.ok(!edge.includes('action === "cleanup-upload"') && client.includes("Guest browsers cannot delete objects from the private bucket."),
  "Anonymous guest requests must never delete temporary objects; only the owner-only expiry cleanup may remove them.");
assert.ok(edge.includes('list("pending", { limit: 1000, offset })') &&
  edge.includes('list(prefix, { limit: 100, offset })'),
  "Owner cleanup must paginate through all pending folders and files instead of stopping at the first page.");
assert.ok(edge.includes('action === "admin-cleanup"') && edge.includes("7 * 24 * 60 * 60 * 1000") && admin.includes('call("admin-cleanup")'),
  "The owner must be able to clean expired private uploads without touching pending moderation records.");
assert.ok(client.includes("async function submitGuestProperty") && client.includes("async function submitGuestBuyer"),
  "The shared client must expose guest property and buyer submission helpers.");
assert.ok(app.includes("api.submitGuestProperty(offer, guestImages, documentFiles") &&
  app.includes("compressGuestImage") &&
  app.includes("guestDocumentMaxBytes = 5 * 1024 * 1024") &&
  app.includes("لا تحتاج إلى إنشاء حساب"),
  "Guest property images must be compressed below the 5 MiB server cap and guest documents must be limited to 5 MiB without bypassing moderation.");
assert.ok(buyer.includes("submitGuestBuyer") && buyer.includes("buyer_preferences?on_conflict=owner_id"),
  "Visitors must use the private buyer request queue while registered users retain saved preferences.");
assert.ok(offers.includes('name="website"') && buyer.includes('name="website"'),
  "Both public intake forms must include a honeypot field.");
assert.ok(adminHtml.includes('id="adminGuestIntake"') && admin.includes('call("admin-list")'),
  "The admin dashboard must expose a working guest moderation workspace.");
assert.ok(boardMigration.includes("private.guest_buyer_publications") &&
  boardMigration.includes("private.guest_buyer_offers") &&
  boardMigration.includes("enable row level security") &&
  boardMigration.includes("layan_guest_list_public_buyer_requests"),
  "Buyer publications and offers must remain in private RLS-protected tables.");
const publicListFn = boardMigration.slice(
  boardMigration.indexOf("create or replace function public.layan_guest_list_public_buyer_requests"),
  boardMigration.indexOf("create or replace function public.layan_admin_list_guest_buyer_publication_candidates")
);
assert.ok(publicListFn.includes("property_type") && publicListFn.includes("request_purpose") &&
  !publicListFn.includes("contact_name") && !publicListFn.includes("contact_phone") &&
  !publicListFn.includes("max_total_price") && !publicListFn.includes("notes"),
  "The public buyer board RPC must return anonymous summaries only.");
assert.ok(autoPublishMigration.includes("layan_admin_list_guest_buyer_requests_with_publication") &&
  edge.includes("layan_admin_list_guest_buyer_requests_with_publication") &&
  adminBoard.includes("row.publication_status==='published'"),
  "The consent publication queue must receive publication status through an admin-only RPC and only offer hiding for published summaries.");
assert.ok(autoPublishMigration.includes("insert into private.guest_buyer_requests") &&
  autoPublishMigration.includes("insert into private.guest_buyer_publications") &&
  autoPublishMigration.includes("get diagnostics v_inserted = row_count") &&
  consentMigration.includes("create or replace function public.layan_guest_submit_buyer") &&
  consentMigration.includes("Deliberately do not create a public publication here.") &&
  !consentMigration.includes("insert into private.guest_buyer_publications"),
  "The historical auto-publication migration must be superseded: new requests stay private until consent and admin approval.");
assert.ok(buyer.includes('name="public_listing_consent"') &&
  buyer.includes('public_listing_consent:d.get("public_listing_consent")==="on"') &&
  buyer.includes("لن يظهر أي ملخص للعامة إلا إذا اخترت الموافقة على نشره، وبعد اعتماد الإدارة") &&
  buyer.includes('form.elements.namedItem("public_listing_consent").checked=false') &&
  consentMigration.includes("v_consent := coalesce") &&
  consentMigration.includes("public_listing_consent_at") &&
  !consentMigration.includes("insert into private.guest_buyer_publications") &&
  consentMigration.includes("r.public_listing_consent is not true") &&
  consentMigration.includes("set status='closed'"),
  "Buyer requests must be private by default, record optional explicit consent, and never auto-publish; legacy non-consented summaries must be hidden.");
const consentQueue = adminBoard.slice(adminBoard.indexOf("(candidates.map"), adminBoard.indexOf("(offers.map"));
assert.ok(admin.includes("row.contact_name") && admin.includes("row.contact_phone") &&
  adminBoard.includes("data.buyerPublicationCandidates") &&
  adminBoard.includes('data-board-action="publish"') &&
  adminBoard.includes("اعتماد ونشر الملخص") &&
  consentQueue.length > 0 &&
  !consentQueue.includes("row.contact_name") && !consentQueue.includes("row.contact_phone"),
  "Private buyer details must stay in the admin-only request queue; the publication review list must show only consented summaries.");
assert.ok(buyerBoardClient.includes('rpc("layan_guest_list_public_buyer_requests"') &&
  buyerBoardClient.includes('action:"submit-buyer-offer"') &&
  buyerBoardClient.includes("referral_terms_accepted"),
  "The public board must list safe summaries and submit offers with explicit referral acknowledgement.");
assert.ok(edge.includes('action === "submit-buyer-offer"') &&
  edge.includes('action === "admin-publish-buyer"') &&
  edge.includes('action === "admin-review-buyer-offer"') &&
  edge.includes("layan_admin_list_guest_buyer_publication_candidates") &&
  edge.includes("layan_admin_list_guest_buyer_offers") &&
  edge.includes("referral_terms_accepted"),
  "The guest intake Edge Function must enforce offer validation and expose admin-only moderation actions.");
assert.ok(adminBoard.includes('call("admin-list")') &&
  adminBoard.includes('"admin-publish-buyer"') &&
  adminBoard.includes('"admin-review-buyer-offer"') &&
  adminBoard.includes('row.public_listing_consent===true') &&
  adminBoard.includes('const action=!consent?') &&
  adminBoard.includes("الطلب ظاهر للإدارة للمراجعة") &&
  adminHtml.includes('admin-buyer-board.js?v=20261223-exchange-purpose-1'),
  "Admin buyer review must show active requests, block publication without explicit consent, and load the fresh script.");
assert.ok(buyerBoard.includes('buyerBoardGrid') && requests.includes('buyer-requests.html') &&
  index.includes('buyer-requests.html') &&
  sw.includes('"./buyer-requests.html"') &&
  sw.includes('"./buyer-requests.js?v=20261201-consent-only-1"') &&
  sw.includes('"./admin-buyer-board.js?v=20261223-exchange-purpose-1"'),
  "The public buyer board must be linked from navigation/forms and included in the PWA shell.");
assert.ok(sw.includes("asyut-aqar-shell-v224-placement-expiry-fallback-20261229") &&
  sw.includes("./pwa.js?v=20261220-mobile-align-4"),
  "The service worker must install the refreshed shell containing the unified first-visit PWA script.");
const appShellMatch = sw.match(/const APP_SHELL = \[([\s\S]*?)\];/);
assert.ok(appShellMatch, "The service worker must declare its offline app shell.");
const appShellUrls = Array.from(appShellMatch[1].matchAll(/^\s*["\']([^"\']+)["\'],?/gm), match =>
  new URL(match[1], "https://asyutq-contract.test/").href
);
assert.equal(new Set(appShellUrls).size, appShellUrls.length,
  "The PWA cache list must not contain duplicate URLs, which would reject cache.addAll() and prevent service worker installation.");
assert.ok(config.includes("[functions.guest-intake]") && sw.includes("./admin-guest-intake.js?v=20261215-admin-guest-intake-live-counter-1"),
  "The Edge Function and admin moderation PWA assets must be configured.");
assert.ok(requests.includes("اعتمدتها الإدارة") && requests.includes("لا يظهر طلب العميل للعامة إلا بموافقته وبعد مراجعة الإدارة"),
  "The buyer request page must explain admin-only intake and consent-gated public summaries.");
assert.ok(offers.includes("gubabase.js?v=20261203-property-video-details-1") &&
  offers.includes("app.js?v=20261208-unified-header-install-1") &&
  offers.includes("buyer.js?v=20261223-exchange-purpose-2") &&
  index.includes("gubabase.js?v=20261203-property-video-details-1") &&
  index.includes("app.js?v=20261217-email-code-dialog-2") &&
  index.includes("buyer.js?v=20261203-building-tower-1") &&
  sw.includes("./gubabase.js?v=20261203-property-video-details-1") &&
  sw.includes("./app.js?v=20261208-unified-header-install-1") &&
  sw.includes("./app.js?v=20261217-email-code-dialog-2") &&
  sw.includes("./buyer.js?v=20261203-building-tower-1") &&
  sw.includes("./buyer.js?v=20261223-exchange-purpose-2"),
  "Each active property page script version must also be present in the PWA offline shell.");
assert.ok(index.includes('<option value="استبدال">استبدال</option>') &&
  offers.includes('<option value="استبدال">استبدال</option>') &&
  listingForm.includes('selected === "استبدال" ? exchangeFields') &&
  index.includes("listing-form.js?v=20261225-exchange-options-1") &&
  offers.includes("listing-form.js?v=20261225-exchange-options-1") &&
  sw.includes("./listing-form.js?v=20261225-exchange-options-1"),
  "The owner listing flow must expose exchange and load its refreshed form controller in both public entry points and the PWA shell.");
assert.ok(buyer.includes('<option value="استبدال">استبدال</option>') &&
  buyer.includes('wantedPurpose==="استبدال"') &&
  offers.includes("buyer.js?v=20261223-exchange-purpose-2") &&
  requests.includes("buyer.js?v=20261223-exchange-purpose-2"),
  "The buyer request flow must expose exchange and filter matching offers by exchange purpose.");


const [pwa, marketplace, area, featured, priceGuide, propertyTemplate, installPages] = await Promise.all([
  read("pwa.js"),
  read("marketplace.html"),
  read("areas/abnub.html"),
  read("featured.html"),
  read("price-guide.html"),
  read("property.html"),
  Promise.all([
    "index.html", "offers.html", "advertiser.html",
    "areas/abnub.html", "areas/abu-tig.html", "areas/al-hadaba.html",
    "areas/assiut-city.html", "areas/dairut.html", "areas/el-badari.html",
    "areas/el-fath.html", "areas/el-ghanayem.html", "areas/el-qusiya.html",
    "areas/manfalut.html", "areas/new-assiut.html", "areas/sahel-selim.html",
    "areas/sidfa.html"
  ].map(read))
]);
assert.ok(app.includes('if (!authenticated && selectedAccountType === "company")') &&
  app.includes('const contactName = form?.querySelector(\'[name="contact_name"]\')') &&
  app.includes('const contactPhone = form?.querySelector(\'[name="contact_phone"]\')') &&
  app.includes('contactName.required = guest') && app.includes('contactPhone.required = guest'),
  "Individual property listings must open for guests with required contact details, while company ads retain authenticated access.");
assert.ok(pwa.includes("views >= 1") && !pwa.includes("views >= 2") &&
  pwa.includes("} else {\n    // Show the site invitation on the first visit on every supported browser.") &&
  pwa.includes("showBanner();"),
  "The PWA install invitation must be shown from the first visit on browsers with or without a native install prompt event.");
const installHandler = pwa.slice(pwa.indexOf("async function install()"), pwa.indexOf("installButton?.addEventListener"));
assert.ok(installHandler.includes('if (choice?.outcome === "accepted") hide();') &&
  installHandler.includes("else showBanner();") &&
  installHandler.includes("catch (error)") &&
  !installHandler.includes("await promptEvent.userChoice;\\n      installPrompt = null;\\n      hide();"),
  "Dismissing or failing the native install prompt must keep the install action visible; hide it only after acceptance or appinstalled.");
const homeTopbarStart = index.indexOf('<header class="topbar">');
const homeBrandEnd = index.indexOf('</a>', index.indexOf('<a class="brand"', homeTopbarStart));
const homeInstallAt = index.indexOf('id="installAppBanner"', homeTopbarStart);
const homeNavAt = index.indexOf('<nav aria-label="القائمة الرئيسية">', homeTopbarStart);
assert.ok(homeTopbarStart >= 0 && homeBrandEnd > homeTopbarStart &&
  homeInstallAt > homeBrandEnd && homeInstallAt < homeNavAt &&
  index.indexOf('id="installAppBanner"') === homeInstallAt,
  "The homepage first-visit install action must sit beside the logo in the top navigation, before the main menu.");
assert.ok(/<div\b(?=[^>]*\bid="installAppBanner")(?=[^>]*\bhidden\b)[^>]*>/.test(index),
  "The static homepage install action must start hidden to prevent a flash in standalone app mode.");
assert.ok(installPages.every(page => page.includes("pwa.js?v=20261208-unified-header-install-1")),
  "Every page that displays the install invitation must load the refreshed first-visit PWA script.");
assert.ok(installPages.every(page => !page.includes("dismissInstallBtn") && !page.includes("install-dismiss")),
  "The install invitation must not show a close control on any public page.");
const listingPagesBuilder = await read("scripts/build-listing-pages.mjs");
assert.ok(installPages.slice(3).every(page => !page.includes("بدون عمولة") && !page.includes("لا تتقاضى عمولة على البيع أو التنازل")) &&
  !listingPagesBuilder.includes("بدون عمولة"),
  "Scheduled area-page generation must not restore unsupported no-commission claims.");
const staticAdFiles = (await readdir(new URL("../../ads/", import.meta.url))).filter(file => /\.html$/i.test(file));
const staticAdPages = await Promise.all(staticAdFiles.map(file => read("ads/" + file)));
assert.ok(propertyTemplate.includes("pwa.js?v=20261208-unified-header-install-1") &&
  staticAdPages.length > 0 &&
  staticAdPages.every(page => page.includes("pwa.js?v=20261208-unified-header-install-1")),
  "New listing pages must use the refreshed PWA script, and every existing static listing page must load it.");
assert.ok(offers.includes("الإعلان العادي مجاني") &&
  offers.includes("عمولة تلقائية") &&
  !offers.includes("بدون عمولة") &&
  !offers.includes("لا تتقاضى عمولة") &&
  marketplace.includes("لا يترتب على مجرد نشر الإعلان عمولة تلقائية"),
  "Listing copy must distinguish free ordinary ads from separately agreed marketing services.");
assert.ok(index.includes("عرض تعريفي للشركة") &&
  index.includes("إعلانات وخدمات مميزة") &&
  !index.includes("الراعي الرسمي لمنصة أسيوط عقار") &&
  !index.includes("شركاء أسيوط عقار") &&
  !featured.includes("الراعي الرسمي لمنصة أسيوط عقار") &&
  !area.includes("لا تتقاضى عمولة على البيع أو التنازل") &&
  priceGuide.includes("pwa.js?v=20261208-unified-header-install-1"),
  "Public copy must not imply official sponsorship or partnerships and area-page commission claims must be corrected.");

assert.ok(serviceMigration.includes("private.guest_service_submissions") &&
  serviceMigration.includes("ALTER COLUMN owner_id DROP NOT NULL") &&
  serviceMigration.includes("ALTER COLUMN contact_phone DROP NOT NULL") &&
  serviceMigration.includes("layan_guest_submit_service") &&
  serviceMigration.includes("GRANT EXECUTE ON FUNCTION public.layan_guest_submit_service(uuid,jsonb,text[],text) TO service_role") &&
  serviceMigration.includes("layan_admin_publish_guest_service_submission") &&
  serviceMigration.includes("private.layan_is_owner()") &&
  serviceMigration.includes("contact_public_consent") &&
  serviceMigration.includes("published_listing_id"),
  "Guest service listings must be stored privately, have no fabricated auth owner, and publish only through owner-approved RPCs.");
assert.ok(serviceMigration.includes("guest_submission_rate_events_submission_kind_check") &&
  serviceMigration.includes("'service'") &&
  serviceMigration.includes("'buyer_offer'") &&
  serviceMigration.includes("layan_guest_pending_service_ids") &&
  serviceMigration.includes("layan_admin_reject_guest_service_submission"),
  "Service submissions must have their own rate limit, pending cleanup protection, and owner-only rejection path.");
assert.ok(edge.includes('action === "submit-service"') &&
  edge.includes('p_kind: "service"') &&
  edge.includes('layan_guest_submit_service') &&
  edge.includes('layan_admin_list_guest_service_submissions') &&
  edge.includes('action === "admin-review-service"') &&
  edge.includes('layan_admin_publish_guest_service_submission') &&
  edge.includes('layan_guest_pending_service_ids'),
  "The Edge Function must validate, rate-limit, privately receive, and owner-moderate guest service submissions.");
assert.ok(client.includes("async function submitGuestService") &&
  client.includes('action: "submit-service"') &&
  client.includes('uploadGuestFiles(submissionId, imageFiles, "images", honeypot)') &&
  client.includes("submitGuestService, createOffer"),
  "The browser helper must upload service images to private storage and submit through the guest intake Edge Function.");
const guestBranchStart=marketplaceScript.indexOf("if(isGuest){");
const guestBranchEnd=marketplaceScript.indexOf("}else{",guestBranchStart);
assert.ok(guestBranchStart>=0 && guestBranchEnd>guestBranchStart &&
  marketplaceScript.slice(guestBranchStart,guestBranchEnd).includes("submitGuestService") &&
  !marketplaceScript.slice(guestBranchStart,guestBranchEnd).includes('api("marketplace_listings"'),
  "Guest service submissions must not write directly to the public marketplace table.");
assert.ok(marketplace.includes('name="contact_name"') &&
  marketplace.includes('name="contact_public_consent"') &&
  marketplace.includes('id="serviceContactConsentField"') &&
  marketplaceScript.includes("consent.required=false") &&
  !marketplaceScript.includes("if(isGuest&&!publicConsent)") &&
  marketplace.includes("marketplace.js?v=20261207-guest-service-intake-1") &&
  marketplace.includes("gubabase.js?v=20261207-guest-service-intake-1"),
  "The service form must require private contact details while allowing guests to keep their number hidden from the public.");
assert.ok(admin.includes("function serviceCard(row)") &&
  admin.includes('call("admin-review-service"') &&
  admin.includes('data-guest-service-decision') &&
  adminHtml.includes('data-guest-services') &&
  adminHtml.includes('data-guest-service-count') &&
  adminGuestCss.includes("grid-template-columns:repeat(3,minmax(0,1fr))"),
  "Guest service submissions must appear in the admin review workspace with owner approval controls.");
assert.ok(sw.includes("asyut-aqar-shell-v224-placement-expiry-fallback-20261229") &&
  sw.includes("./marketplace.js?v=20261207-guest-service-intake-1") &&
  sw.includes("./gubabase.js?v=20261207-guest-service-intake-1") &&
  sw.includes("./admin-guest-intake.js?v=20261215-admin-guest-intake-live-counter-1"),
  "The refreshed PWA shell must cache the guest service client, marketplace form, and admin review code.");

assert.ok(admin.includes("payload?.request_purpose") &&
  admin.includes('return match ? match[1] : "شراء"'),
  "Admin buyer matching must use structured request purpose and only fall back to legacy notes.");
assert.ok(admin.includes('["عماره", "عماره سكنيه", "عماره سكنيه كامله", "برج"]') &&
  admin.includes('wanted === "مكتب اداري"') &&
  admin.includes('wanted === "عياده طبيه"'),
  "Buyer matching must normalize building, tower, office and medical unit types.");
assert.ok(admin.includes("const cityMatch") && admin.includes("const areaMatch") &&
  admin.includes("const monthlyKnown") &&
  admin.includes("paid_amount already includes down_payment"),
  "Missing location and installment fields must stay unknown and upfront totals must not double-count.");
assert.ok(admin.includes("function loadMatchingOffers") &&
  admin.includes("function rankedBuyerOffers") &&
  admin.includes("agi-match-panel") &&
  adminGuestCss.includes(".agi-match-panel"),
  "Buyer-property matching must load active offers and display ranked results in the admin intake view.");

console.log("PASS: guest property/service/buyer intake, private contact data, consent-gated admin publication, rate limiting, OTP-preserving client routing and admin PWA contracts.");
// Keep the paginated cleanup and nullable storage metadata contract covered by CI.
