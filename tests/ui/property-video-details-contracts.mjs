#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
const [
  index, offers, listingForm, app, client, propertyPage, propertyHtml, myListings,
  ownerEdit, adminEdit, adminReview, guestAdmin, edge, migration, storageSetup, propertyTextFields, submitFeedbackCss
] = await Promise.all([
  read("index.html"), read("offers.html"), read("listing-form.js"), read("app.js"),
  read("gubabase.js"), read("property.js"), read("property.html"), read("my-listings.js"),
  read("admin-edits.js"), read("admin-ad-manager.js"), read("admin.js"),
  read("admin-guest-intake.js"), read("supabase/functions/guest-intake/index.ts"),
  read("supabase/migrations/20261203230000_property_text_details_and_video_media.sql"),
  read("_review/PROPERTY_VIDEO_STORAGE_SETUP_20261203.md"),
  read("assets/js/property-text-fields.js"), read("assets/theme/offer-submit-feedback.css")
]);

for (const [page, name] of [[index, "home add form"], [offers, "offers add form"]]) {
  for (const field of ["area_details", "bedrooms_details", "price_details"]) {
    assert.ok(page.includes('name="' + field + '" type="hidden"'), name + " must keep the existing details column in a hidden paired input");
  }
  for (const [field, kind, details] of [["area_m2","area","area_details"],["bedrooms","bedrooms","bedrooms_details"],["total_price","price","price_details"]]) {
    assert.ok(page.includes('name="' + field + '" type="text"'), name + " must accept Arabic text in the same visible " + field + " input");
    assert.ok(page.includes('data-property-text-field="' + kind + '" data-details-target="' + details + '"'), name + " must map " + field + " to its existing details column");
  }
  assert.doesNotMatch(page, /تفاصيل المساحة \(اختياري\)|تفاصيل الغرف \(اختياري\)|تفاصيل السعر \(اختياري\)/, name + " must not render duplicate visible detail inputs");
  assert.match(page, /accept="video\/mp4,\.mp4"/, name + " must accept MP4 only for direct video uploads");
  assert.match(page, /15 ميجابايت/, name + " must show the direct-video size limit");
}
assert.ok(listingForm.includes('field("area_m2")') &&
  listingForm.includes('field("bedrooms")') &&
  !listingForm.includes('field("area_details")') &&
  !listingForm.includes('field("bedrooms_details")') &&
  listingForm.includes('field("video_file")') &&
  listingForm.includes('field("video_url")'),
  "The organized listing form must keep one visible combined field per number and preserve the video controls.");

assert.ok(listingForm.includes('submitDock.className = "lf-submit-dock"') &&
  listingForm.includes("submitDock.appendChild(status)") &&
  listingForm.includes("submitDock.appendChild(submit)"),
  "The submission status must stay beside the submit button while the form scrolls.");
assert.ok(index.includes("offer-submit-feedback.css?v=20261204-1") &&
  offers.includes("offer-submit-feedback.css?v=20261204-1") &&
  submitFeedbackCss.includes(".lf-submit-dock.has-status") &&
  submitFeedbackCss.includes("@media (max-width: 640px)") &&
  submitFeedbackCss.includes("safe-area-inset-bottom"),
  "Both desktop and mobile property entry points must load the responsive sticky submission feedback.");
assert.ok(app.includes("offerSubmissionInProgress || !form.reportValidity()") &&
  app.includes('submitButton.textContent = "جارٍ الإرسال..."') &&
  app.includes('submitButton.setAttribute("aria-busy", "true")') &&
  app.includes("جارٍ رفع فيديو العقار (") &&
  app.includes("offerSubmissionInProgress = false;"),
  "The submit action must guard duplicate taps, show upload progress and restore controls after completion.");

assert.ok(app.includes('parsePropertyField("area_m2", "area")') &&
  app.includes('parsePropertyField("bedrooms", "bedrooms")') &&
  app.includes('parsePropertyField("total_price", "price")') &&
  app.includes("area_m2: areaEntry.number") &&
  app.includes("area_details: areaEntry.details || \"\"") &&
  app.includes("bedrooms_details: bedroomsEntry.details || \"\"") &&
  app.includes("price_details: priceEntry.details || \"\"") &&
  app.includes("normalizeYouTubeUrl") &&
  app.includes("api.uploadPropertyVideo(selectedVideo)") &&
  app.includes("offer.video_staging_path = uploadedVideoPath") &&
  app.includes("api.submitGuestProperty(offer, guestImages, documentFiles, selectedVideo"),
  "Both signed-in and guest property submissions must carry details and their selected video source.");
assert.ok(app.includes("offerCreationAttempted = true;") &&
  app.includes("!offerCreationAttempted || definiteOfferRejection") &&
  app.includes("mediaCanBeCleaned && uploadedVideoPath"),
  "A possibly committed property creation must retain its uploaded media until the result is known.");
assert.ok(app.includes("bedroomsEntry.details ? null : 0"),
  "Text-only bedroom descriptions must not be saved with a misleading numeric zero.");
assert.ok(app.includes("String.fromCharCode(...head.slice(4, 8)) === \"ftyp\"") &&
  app.includes("15 * 1024 * 1024"),
  "The client must validate MP4 signatures and cap direct property videos at 15 MiB.");

assert.ok(client.includes("const videoBucket = \"layan_property_videos\"") &&
  client.includes("async function uploadPropertyVideo") &&
  client.includes("owner-upload-video") &&
  client.includes("owner-delete-video") &&
  client.includes("async function deleteUploadedPropertyVideo") &&
  client.includes('videoPaths = videoFile ? await uploadGuestFiles(submissionId, [videoFile], "videos"') &&
  client.includes("const definiteRejection = status >= 400 && status < 500 && ![408, 409, 425, 429].includes(status)") &&
  client.includes("cleanupGuestUploads(submissionId, cached.imagePaths, cached.documentPaths, cached.videoPaths)"),
  "Authenticated owner uploads and private guest MP4 uploads must use their respective account/submission paths.");
assert.ok(client.includes("video_path: cached.videoPaths[0] || null") &&
  client.includes("area_details: String(offer.area_details") &&
  client.includes("video_url: String(offer.video_url"),
  "Guest payloads must carry temporary video path and property descriptive fields.");

assert.ok(propertyPage.includes("layan_property_videos") &&
  propertyPage.includes("youtube-nocookie.com/embed/") &&
  propertyPage.includes("<video controls playsinline") &&
  propertyPage.includes('makeFact("المساحة", [row.area_m2 ? row.area_m2 + " م²" : "", withoutRepeatedUnit(row.area_details') &&
  propertyPage.includes("row.price_details"),
  "Published property details must render descriptive fields and YouTube/MP4 playback.");
assert.ok(propertyPage.includes("withoutRepeatedUnit(row.area_details") && propertyPage.includes("withoutRepeatedUnit(row.price_details"),
  "Property details must combine values with their descriptive text without repeating units.");
assert.ok(myListings.includes("withoutRepeatedUnit(x.area_details") && myListings.includes("withoutRepeatedUnit(x.price_details"),
  "Owner listing cards must avoid repeating area and price units.");
assert.ok(propertyHtml.includes("property-video-details.css"),
  "Property details page must load the standalone video presentation stylesheet.");

assert.ok(myListings.includes("videoPreview(x.video_url)") &&
  myListings.includes("video_staging_path,building_floors") &&
  myListings.includes("auth.uploadPropertyVideo(editing.videoFile)") &&
  myListings.includes("changes.video_staging_path = uploadedVideo") &&
  myListings.includes("auth.deleteUploadedPropertyVideo"),
  "Owners must be able to view, replace and clean up their uploaded video during listing edits.");
assert.ok(myListings.includes('"property-area"') &&
  myListings.includes('"property-bedrooms"') &&
  myListings.includes('"property-price"') &&
  myListings.includes("propertyText?.compose(source.area_m2, source.area_details)") &&
  myListings.includes("propertyDetails[detailsName] = parsed.details || null"),
  "Owner editing must use one visible field and preserve the paired descriptive details.");
assert.ok(myListings.includes("saveAttempted = true;") &&
  myListings.includes("if ((!saveAttempted || definiteRejection) && !updateSaved && uploadedVideo)") &&
  myListings.includes("await load({ preserveOnError: true })") &&
  myListings.includes("if (preserveOnError)"),
  "A possibly committed edit must retain uploaded media, and a failed refresh must preserve the saved status and listing view.");
assert.ok(ownerEdit.includes("video_url: \"فيديو العقار\"") &&
  adminEdit.includes('["video_url","رابط فيديو يوتيوب","url",false]') &&
  adminEdit.includes('key === "video_url" ? (el.value.trim() || null)'),
  "Admin edit surfaces must identify the new fields and allow YouTube links.");

assert.ok(adminReview.includes("area_details") &&
  adminReview.includes("bedrooms_details") &&
  adminReview.includes("price_details") &&
  adminReview.includes("x.video_url"),
  "Admin property review must display descriptive details and video previews.");
assert.ok(guestAdmin.includes("video_preview_url") &&
  guestAdmin.includes("agi-video-review"),
  "Guest moderation must show a signed preview of the private uploaded video.");

assert.ok(edge.includes("https://layannew-git-feat-property-text-details-vid-0e5316-mostafa-6511.vercel.app") &&
  edge.includes('const PUBLIC_VIDEO_BUCKET = "layan_property_videos"') &&
  edge.includes('["images", "documents", "videos"]') &&
  edge.includes('requestUrl.searchParams.get("action") === "owner-upload-video"') &&
  edge.includes('action === "owner-delete-video"') &&
  edge.includes('.contains("pending_update", { video_staging_path: path })') &&
  edge.includes('لا يمكن حذف فيديو ما زال مرتبطًا بإعلان أو تعديل قيد المراجعة') &&
  edge.includes('action === "admin-review-owner-video"') &&
  edge.includes('action === "admin-preview-owner-video"') &&
  edge.includes('mime === "video/mp4"') &&
  edge.includes('15 * 1024 * 1024') &&
  edge.includes("createSignedUrl(videoPath, 300)") &&
  edge.includes("async function promoteGuestVideo") &&
  edge.includes("await promoteGuestVideo(submission, Number(offerId))") &&
  edge.includes("...(submission.payload?.video_path ? [String(submission.payload.video_path)] : [])"),
  "Guest videos must remain private for moderation, be signed for admin preview, promote on approval and be cleaned up after a decision.");

const guestVideoPromotionStart = edge.indexOf("async function promoteGuestVideo");
const guestVideoPromotionEnd = edge.indexOf("\n  try {", guestVideoPromotionStart);
const guestVideoPromotion = edge.slice(guestVideoPromotionStart, guestVideoPromotionEnd);
assert.ok(
  guestVideoPromotion.includes("const { data: confirmedOffer, error: confirmationError }") &&
  guestVideoPromotion.includes("confirmedOffer?.video_url === publicUrl") &&
  guestVideoPromotion.includes("تم الاحتفاظ بالملف العام لإعادة المحاولة"),
  "Guest video promotion must verify an uncertain database update and preserve the public file for safe retries."
);
assert.doesNotMatch(
  guestVideoPromotion,
  /storage\.from\(PUBLIC_VIDEO_BUCKET\)\.remove/,
  "An uncertain guest-video database update must never delete a potentially linked public object."
);
assert.ok(
  edge.includes('isVideo ? "حجم الفيديو يجب ألا يتجاوز 15 ميجابايت." : "حجم الملف يجب ألا يتجاوز 5 ميجابايت."'),
  "Guest MP4 upload errors must report the 15 MiB video limit instead of the image/document limit."
);

assert.ok(migration.includes("ADD COLUMN IF NOT EXISTS area_details text") &&
  migration.includes("ADD COLUMN IF NOT EXISTS bedrooms_details text") &&
  migration.includes("ADD COLUMN IF NOT EXISTS price_details text") &&
  migration.includes("ADD COLUMN IF NOT EXISTS video_url text") &&
  migration.includes("ADD COLUMN IF NOT EXISTS video_staging_path text") &&
  migration.includes("layan_admin_review_owner_video") &&
  migration.includes("'area_details'") &&
  migration.includes("'bedrooms_details'") &&
  migration.includes("'price_details'") &&
  migration.includes("'video_url'") &&
  migration.includes("layan_copy_guest_property_text_details") &&
  migration.includes("AND url IS DISTINCT FROM p_old.video_url") &&
  migration.includes("offers/guest/[0-9a-f-]{36}/[0-9a-f-]{36}") &&
  migration.includes("SECURITY DEFINER") &&
  !/ALTER\s+TABLE\s+storage\.(?:buckets|objects)/i.test(migration),
  "The database migration must be additive, preserve numeric fields, copy guest details only on approval, and avoid direct Storage catalog mutations.");

assert.ok(storageSetup.includes("Create a bucket named layan_property_videos") &&
  storageSetup.includes("Leave layan_real_estat unchanged at 5 MiB") &&
  storageSetup.includes("owner-pending/{owner_id}/videos/{uuid}.mp4") &&
  storageSetup.includes("signed URL") &&
  storageSetup.includes("asyut-guest-intake") &&
  storageSetup.includes("video/mp4") &&
  storageSetup.includes("Do not create or update Storage buckets or policies by running the application migration as SQL"),
  "The rollout guide must document the two bucket settings, public/private boundary and approval-first rollout.");

const parserSandbox = { window: {} };
vm.runInNewContext(propertyTextFields, parserSandbox);
const parser = parserSandbox.window.ASYUT_PROPERTY_TEXT_FIELDS;
const plain = value => JSON.parse(JSON.stringify(value));
assert.deepEqual(plain(parser.parse("٢٢٠ متر صافي", "area")), {
  number: 220, details: "متر صافي", hasDetails: true
});
assert.deepEqual(plain(parser.parse("٣ غرف نوم + ريسبشن", "bedrooms")), {
  number: 3, details: "غرف نوم + ريسبشن", hasDetails: true
});
assert.deepEqual(plain(parser.parse("١٣٠٠٠ جنيه قابل للتفاوض", "price")), {
  number: 13000, details: "جنيه قابل للتفاوض", hasDetails: true
});
assert.equal(parser.parse("١٣ ألف للمتر", "price").number, null,
  "Ambiguous shorthand prices must remain text, not be guessed as numeric values.");
assert.equal(parser.parse("-٢٠٠", "area").number, null,
  "Negative property values must remain text, not become stored numeric values.");
assert.deepEqual(plain(parser.parse("١٣٠٠٠", "price")), {
  number: 13000, details: null, hasDetails: false
});
assert.equal(parser.compose(220, "متر صافي"), "220 — متر صافي");
assert.deepEqual(plain(parser.parse(parser.compose(3, "غرف نوم + ريسبشن"), "bedrooms")), {
  number: 3, details: "غرف نوم + ريسبشن", hasDetails: true
});

console.log("PASS: one-input Arabic number/text parsing, YouTube/MP4 paths, guest moderation/privacy, owner editing, admin review, additive migration and Storage rollout contracts.");
