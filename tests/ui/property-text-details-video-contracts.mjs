#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
const [
  migration, edge, client, app, home, offers, property, ownerListings,
  adminReview, listingForm
] = await Promise.all([
  read("supabase/migrations/20261203230000_property_text_details_and_video_media.sql"),
  read("supabase/functions/guest-intake/index.ts"),
  read("gubabase.js"),
  read("app.js"),
  read("index.html"),
  read("offers.html"),
  read("property.js"),
  read("my-listings.js"),
  read("admin-guest-intake.js"),
  read("listing-form.js"),
]);

// Arabic descriptions are entered in the same visible field as the number;
// the client extracts a numeric value and stores the remaining words separately.
for (const form of [home, offers]) {
  assert.match(form, /name="area_m2" type="text" inputmode="decimal"/, "Area must accept text in the same field.");
  assert.match(form, /name="bedrooms" type="text" inputmode="numeric"/, "Bedrooms must accept text in the same field.");
  assert.match(form, /name="total_price" type="text" inputmode="decimal"/, "Price must accept text in the same field.");
  assert.doesNotMatch(form, /name="area_details"|name="bedrooms_details"|name="price_details"/, "Separate detail inputs must not be shown.");
}
assert.match(app, /parseNumericText/);
assert.match(app, /const compound = normalized\.match/ , "New listings must parse compound Arabic amounts such as مليون و٥٠٠ ألف.");
assert.match(ownerListings, /const compound = normalized\.match/, "Listing edits must parse compound Arabic amounts the same way.");
assert.match(app, /area_details:\s*parsedArea\.details/);
assert.match(app, /bedrooms_details:\s*parsedBedrooms\.details/);
assert.match(app, /price_details:\s*parsedPrice\.details/);
assert.match(ownerListings, /type === "numericText"/);
assert.match(ownerListings, /splitNumericText/);
assert.match(client, /area_details:\s*String\(offer\.area_details/);
assert.match(client, /bedrooms_details:\s*String\(offer\.bedrooms_details/);
assert.match(client, /price_details:\s*String\(offer\.price_details/);
assert.match(migration, /area_details text/);
assert.match(migration, /bedrooms_details text/);
assert.match(migration, /price_details text/);
assert.match(property, /تفاصيل المساحة/);
assert.match(property, /تفاصيل الغرف/);
assert.match(property, /property-price-details/);
assert.match(ownerListings, /area_details/);
assert.match(ownerListings, /bedrooms_details/);
assert.match(ownerListings, /price_details/);

// Public owner videos use a dedicated MP4-only bucket; visitor videos stay private.
// The existing public image bucket remains unchanged at its current 5 MiB limit.
assert.match(migration, /VALUES \('layan_property_videos', 'layan_property_videos', true, 15728640, ARRAY\['video\/mp4'\]/);
assert.match(migration, /UPDATE storage\.buckets[\s\S]*?WHERE id = 'asyut-guest-intake'/);
assert.doesNotMatch(migration, /WHERE id = 'layan_real_estat'/, "The existing image bucket must retain its current limit and MIME types.");
assert.ok(migration.includes("[a-z0-9-]+") && migration.includes(".supabase\\.co/storage/v1/object/public/layan_real_estat"), "Property image URLs must support isolated Supabase projects.");
assert.equal((migration.match(/'video\/mp4'/g) || []).length >= 2, true, "MP4 must be allowed in the dedicated video and private guest buckets.");
assert.equal((migration.match(/file_size_limit = 15728640/g) || []).length, 2, "The video and private guest buckets must match the 15 MiB application cap.");
assert.match(migration, /CREATE POLICY "Owners upload own LAYAN property videos"/);
assert.match(migration, /CREATE POLICY "Owners delete own LAYAN property videos"/);
assert.match(migration, /owner_id IS NULL[\s\S]*offers\/guest\//, "Guest video URLs must be scoped to the approved guest namespace.");
assert.match(migration, /owner_id IS NOT NULL[\s\S]*offers\//, "Owner video URLs must be scoped to the listing owner's namespace.");

// Browser upload uses one MP4, verifies the signature, and routes visitor media
// through the private Edge Function rather than uploading anonymously to a public bucket.
assert.match(home, /id="videoFileInput"[^>]*accept="video\/mp4,.mp4"/);
assert.match(offers, /id="videoFileInput"[^>]*accept="video\/mp4,.mp4"/);
assert.match(app, /selectedVideo\.size > 15 \* 1024 \* 1024/);
assert.match(app, /api\.uploadPropertyVideo\(selectedVideo\)/);
assert.match(app, /api\.submitGuestProperty\(offer, guestImages, documentFiles, selectedVideo/);
assert.match(client, /async function uploadPropertyVideo/);
assert.match(client, /const videoBucket = "layan_property_videos"/);
assert.match(client, /const path = "offers\/" \+ session\.user\.id \+ "\/videos\//);
assert.match(client, /async function uploadGuestFiles/);
assert.match(client, /kind === "videos"/);
assert.match(client, /videoPaths = videoFile \? await uploadGuestFiles/);
assert.match(client, /video_path: cached\.videoPaths\[0\] \|\| null/);

// Server caps request and streamed-body size, validates the MP4 signature, keeps
// pending guest videos private, and only promotes them after admin approval.
assert.match(edge, /uploadKind === "videos" \? 15 \* 1024 \* 1024/);
assert.match(edge, /function isAllowedOrigin\(origin: string \| null\)/, "Preview CORS must recognize current Vercel deployment URLs.");
assert.ok(edge.includes("layannew-[a-z0-9-]+-mostafa-6511"), "Preview CORS must stay within this project deployment namespace.");
assert.match(edge, /const maxSize = isVideo \? 15 \* 1024 \* 1024/);
assert.match(edge, /\["images", "documents", "videos"\]/);
assert.match(edge, /kind === "videos" \? "mp4"/);
assert.match(edge, /String\.fromCharCode\(\.\.\.bytes\.slice\(4, 8\)\) === "ftyp"/);
assert.match(edge, /async function promoteGuestVideo/);
assert.match(edge, /service\.storage\.from\(BUCKET\)\.download\(privatePath\)/);
assert.match(edge, /service\.storage\.from\(PUBLIC_VIDEO_BUCKET\)\.upload\(publicPath/);
assert.match(edge, /const PUBLIC_BUCKET = "layan_real_estat"/);
assert.match(edge, /const PUBLIC_VIDEO_BUCKET = "layan_property_videos"/);
assert.match(edge, /service\.storage\.from\(PUBLIC_BUCKET\)\.upload\(publicPath/);

assert.match(edge, /await promoteGuestVideo\(submission/);
assert.match(edge, /createSignedUrl\(videoPath, 300\)/);
assert.match(edge, /payload\?\.video_path/);
assert.match(edge, /حجم الفيديو يجب ألا يتجاوز 15 ميجابايت/);
assert.match(adminReview, /video_preview_url/);
assert.match(adminReview, /<video controls playsinline/);

// Public property view and owner dashboard can play videos; edit flow keeps a
// saved URL and details under the existing owner-review rules.
assert.match(property, /property-video-card/);
assert.match(property, /layan_property_videos/);
assert.match(ownerListings, /<video class="my-listing-video" controls playsinline/);
assert.match(ownerListings, /layan_property_videos/);
assert.match(ownerListings, /\["video_url", "رابط فيديو يوتيوب/);
assert.match(ownerListings, /id="myEditVideoFile" accept="video\/mp4,.mp4"/);
assert.match(ownerListings, /auth\.uploadPropertyVideo\(editing\.videoFile\)/);

assert.match(listingForm, /field\("video_file"\)/);
assert.match(listingForm, /field\("video_url"\)/);

console.log("PASS: Arabic descriptive text fields, numeric-value preservation, MP4 Storage limits, private guest upload/moderation, owner upload, admin preview, and public playback contracts.");
