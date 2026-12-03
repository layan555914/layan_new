#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
const [
  index, offers, listingForm, app, client, propertyPage, propertyHtml, myListings,
  ownerEdit, adminEdit, adminReview, guestAdmin, edge, migration, storageSetup
] = await Promise.all([
  read("index.html"), read("offers.html"), read("listing-form.js"), read("app.js"),
  read("gubabase.js"), read("property.js"), read("property.html"), read("my-listings.js"),
  read("admin-edits.js"), read("admin-ad-manager.js"), read("admin.js"),
  read("admin-guest-intake.js"), read("supabase/functions/guest-intake/index.ts"),
  read("supabase/migrations/20261203230000_property_text_details_and_video_media.sql"),
  read("_review/PROPERTY_VIDEO_STORAGE_SETUP_20261203.md")
]);

for (const [page, name] of [[index, "home add form"], [offers, "offers add form"]]) {
  for (const field of ["area_details", "bedrooms_details", "price_details", "video_url"]) {
    assert.ok(page.includes('name="' + field + '"'), name + " must expose " + field);
  }
  assert.match(page, /accept="video\/mp4,\.mp4"/, name + " must accept MP4 only for direct video uploads");
  assert.match(page, /15 ميجابايت/, name + " must show the direct-video size limit");
}
assert.ok(listingForm.includes('field("area_details")') &&
  listingForm.includes('field("bedrooms_details")') &&
  listingForm.includes('field("video_file")') &&
  listingForm.includes('field("video_url")'),
  "The organized listing form must place free-text details and video controls in the right sections.");

assert.ok(app.includes("area_details: value(\"area_details\")") &&
  app.includes("bedrooms_details: value(\"bedrooms_details\")") &&
  app.includes("price_details: value(\"price_details\")") &&
  app.includes("normalizeYouTubeUrl") &&
  app.includes("api.uploadPropertyVideo(selectedVideo)") &&
  app.includes("api.submitGuestProperty(offer, guestImages, documentFiles, selectedVideo"),
  "Both signed-in and guest property submissions must carry details and their selected video source.");
assert.ok(app.includes("String.fromCharCode(...head.slice(4, 8)) === \"ftyp\"") &&
  app.includes("15 * 1024 * 1024"),
  "The client must validate MP4 signatures and cap direct property videos at 15 MiB.");

assert.ok(client.includes("const videoBucket = \"layan_property_videos\"") &&
  client.includes("async function uploadPropertyVideo") &&
  client.includes("offers/\" + session.user.id + \"/videos/") &&
  client.includes("async function deleteUploadedPropertyVideo") &&
  client.includes('videoPaths = videoFile ? await uploadGuestFiles(submissionId, [videoFile], "videos"'),
  "Authenticated owner uploads and private guest MP4 uploads must use their respective account/submission paths.");
assert.ok(client.includes("video_path: cached.videoPaths[0] || null") &&
  client.includes("area_details: String(offer.area_details") &&
  client.includes("video_url: String(offer.video_url"),
  "Guest payloads must carry temporary video path and property descriptive fields.");

assert.ok(propertyPage.includes("layan_property_videos") &&
  propertyPage.includes("youtube-nocookie.com/embed/") &&
  propertyPage.includes("<video controls playsinline") &&
  propertyPage.includes("makeFact(\"تفاصيل المساحة\", row.area_details)") &&
  propertyPage.includes("row.price_details"),
  "Published property details must render descriptive fields and YouTube/MP4 playback.");
assert.ok(propertyHtml.includes("property-video-details.css"),
  "Property details page must load the standalone video presentation stylesheet.");

assert.ok(myListings.includes("layan_property_videos") &&
  myListings.includes("videoPreview(x.video_url)") &&
  myListings.includes("auth.uploadPropertyVideo(editing.videoFile)") &&
  myListings.includes("changes.video_url = uploadedVideo") &&
  myListings.includes("auth.deleteUploadedPropertyVideo"),
  "Owners must be able to view, replace and clean up their uploaded video during listing edits.");
assert.ok(myListings.includes('["area_details", "تفاصيل المساحة"') &&
  myListings.includes('["bedrooms_details", "تفاصيل الغرف"') &&
  myListings.includes('["price_details", "تفاصيل السعر"'),
  "Owner editing must expose all descriptive detail fields.");
assert.ok(ownerEdit.includes("video_url: \"فيديو العقار\"") &&
  adminEdit.includes('["video_url","رابط فيديو يوتيوب","url",false]'),
  "Admin edit surfaces must identify the new fields and allow YouTube links.");

assert.ok(adminReview.includes("area_details") &&
  adminReview.includes("bedrooms_details") &&
  adminReview.includes("price_details") &&
  adminReview.includes("x.video_url"),
  "Admin property review must display descriptive details and video previews.");
assert.ok(guestAdmin.includes("video_preview_url") &&
  guestAdmin.includes("agi-video-review"),
  "Guest moderation must show a signed preview of the private uploaded video.");

assert.ok(edge.includes('const PUBLIC_VIDEO_BUCKET = "layan_property_videos"') &&
  edge.includes('["images", "documents", "videos"]') &&
  edge.includes('mime === "video/mp4"') &&
  edge.includes('15 * 1024 * 1024') &&
  edge.includes("createSignedUrl(videoPath, 300)") &&
  edge.includes("async function promoteGuestVideo") &&
  edge.includes("await promoteGuestVideo(submission, Number(offerId))") &&
  edge.includes("...(submission.payload?.video_path ? [String(submission.payload.video_path)] : [])"),
  "Guest videos must remain private for moderation, be signed for admin preview, promote on approval and be cleaned up after a decision.");

assert.ok(migration.includes("ADD COLUMN IF NOT EXISTS area_details text") &&
  migration.includes("ADD COLUMN IF NOT EXISTS bedrooms_details text") &&
  migration.includes("ADD COLUMN IF NOT EXISTS price_details text") &&
  migration.includes("ADD COLUMN IF NOT EXISTS video_url text") &&
  migration.includes("'area_details'") &&
  migration.includes("'bedrooms_details'") &&
  migration.includes("'price_details'") &&
  migration.includes("'video_url'") &&
  migration.includes("layan_copy_guest_property_text_details") &&
  migration.includes("SECURITY DEFINER") &&
  !/ALTER\s+TABLE\s+storage\.(?:buckets|objects)/i.test(migration),
  "The database migration must be additive, preserve numeric fields, copy guest details only on approval, and avoid direct Storage catalog mutations.");

assert.ok(storageSetup.includes("Create a bucket named layan_property_videos") &&
  storageSetup.includes("Leave layan_real_estat unchanged at 5 MiB") &&
  storageSetup.includes("**SELECT — Owners read own LAYAN property videos**") &&
  storageSetup.includes("asyut-guest-intake") &&
  storageSetup.includes("video/mp4") &&
  storageSetup.includes("Do not create or update Storage buckets or policies by running the application migration as SQL"),
  "The rollout guide must document the two bucket settings, public/private boundary and approval-first rollout.");
console.log("PASS: property numeric-plus-text details, YouTube/MP4 paths, guest moderation/privacy, owner editing, admin review, additive migration and Storage rollout contracts.");
