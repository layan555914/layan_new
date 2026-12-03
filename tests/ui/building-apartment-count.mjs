import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
const [
  home, offers, app, databaseClient, details, ownerListings, admin, guestReview, migration, guestIntake
] = await Promise.all([
  read("index.html"),
  read("offers.html"),
  read("app.js"),
  read("gubabase.js"),
  read("property.js"),
  read("my-listings.js"),
  read("admin.js"),
  read("admin-guest-intake.js"),
  read("supabase/migrations/20261203140000_add_building_apartment_count.sql"),
  read("supabase/functions/guest-intake/index.ts")
]);

for (const [page, html] of [["home", home], ["offers", offers]]) {
  assert.match(html, /<option value="عمارة \/ برج">عمارة \/ برج<\/option>/, page + " must offer the building/tower property type.");
  assert.match(html, /name="building_apartment_count" type="number" min="1" max="10000"/, page + " must include the apartment-count input.");
  assert.match(html, /id="buildingApartmentCountField" hidden/, page + " must keep the count input conditional.");
}

assert.match(app, /if \(\/عمارة\|برج\/\.test\(t\)\) return "building";/);
assert.match(app, /buildingCountInput\.required = isBuilding;/);
assert.match(app, /Number\.isInteger\(offer\.building_apartment_count\)/, "Building count must be an integer.");
assert.match(app, /offer\.building_apartment_count < 1 \|\| offer\.building_apartment_count > 10000/, "Building count must stay in the supported range.");
assert.match(app, /building_apartment_count: value\("building_apartment_count"\)/, "Form submission must include the apartment count.");

assert.match(databaseClient, /building_apartment_count: offer\.building_apartment_count/, "Authenticated offer creation must persist the count.");
assert.match(databaseClient, /delete legacyPayload\.building_apartment_count/, "Legacy non-building ads must remain compatible while the additive migration is staged.");
assert.match(details, /عدد الشقق داخل العمارة \/ البرج/);
assert.match(details, /"building_apartment_count"/, "Property details must fetch the count.");

assert.match(ownerListings, /\["building_apartment_count", "عدد الشقق داخل العمارة \/ البرج", "int"/);
assert.match(ownerListings, /Object\.prototype\.hasOwnProperty\.call\(changes, "building_apartment_count"\)/);
assert.match(admin, /building_apartment_count/);
assert.match(guestReview, /\["عدد الشقق داخل العمارة \/ البرج","building_apartment_count"\]/);
assert.match(guestIntake, /buildingCountOk/);
assert.match(guestIntake, /Number\.isInteger\(buildingApartmentCount\)/);
assert.match(guestIntake, /buildingApartmentCount <= 10000/);

assert.match(migration, /ADD COLUMN IF NOT EXISTS building_apartment_count integer/);
assert.match(migration, /building_apartment_count BETWEEN 1 AND 10000/);
assert.match(migration, /'building_apartment_count'/, "Owner edit allowlist must include the apartment count.");
assert.match(migration, /building_apartment_count = r\.building_apartment_count/, "Owner edit application must persist the count.");
assert.match(migration, /NULLIF\(s\.payload->>'building_apartment_count',''\)::integer/, "Guest approval must transfer the count to the published ad.");

console.log("PASS: building/tower selection, conditional count validation, offer persistence, owner edits, admin review and staged database migration are connected.");
