import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
const [buyer, migration, buildingMigration] = await Promise.all([
  read("buyer.js"),
  read("supabase/migrations/20261201160000_align_buyer_preference_property_types.sql"),
  read("supabase/migrations/20261203132000_building_property_details.sql"),
]);

const formMatch = buyer.match(/<select name="property_type" required>([\s\S]*?)<\/select>/);
assert.ok(formMatch, "Buyer preference form must expose its property type selector.");
const uiTypes = [...formMatch[1].matchAll(/<option value="([^"]+)"/g)].map(match => match[1]);
assert.ok(uiTypes.length > 0, "Buyer preference selector must contain options.");

const arrayMatch = migration.match(/ADD CONSTRAINT buyer_preferences_property_type_check[\s\S]*?ARRAY\[([\s\S]*?)\]\)/);
assert.ok(arrayMatch, "Migration must recreate the buyer property type check constraint.");
const initialAllowedTypes = [...arrayMatch[1].matchAll(/'([^']+)'::text/g)].map(match => match[1]);
const allowedTypes = new Set([...initialAllowedTypes, ...buildingBuyerTypes]);

for (const type of uiTypes) {
  assert.ok(allowedTypes.has(type), `Database constraint must allow UI option: ${type}`);
}
assert.ok(allowedTypes.has("أرض"), "Legacy land preference value must remain valid.");
assert.ok(allowedTypes.has("أي نوع"), "The broad any-type option must remain valid.");
assert.match(migration, /DROP CONSTRAINT IF EXISTS buyer_preferences_property_type_check/);
const buildingBuyerConstraint = buildingMigration.match(/ADD CONSTRAINT buyer_preferences_property_type_check[\s\S]*?ARRAY\[([\s\S]*?)\]\)/);
assert.ok(buildingBuyerConstraint, "Building details migration must update buyer preference property types.");
const buildingBuyerTypes = [...buildingBuyerConstraint[1].matchAll(/'([^']+)'::text/g)].map(match => match[1]);
assert.ok(buyer.includes('<option value="عمارة">عمارة سكنية كاملة</option>') &&
  buyer.includes('<option value="برج">برج كامل</option>') &&
  buildingBuyerTypes.includes("عمارة") && buildingBuyerTypes.includes("برج") &&
  buildingBuyerTypes.includes("عمارة سكنية"),
  "Buyer requests must be able to ask for buildings and towers while retaining the historical complete-building type.");
assert.match(buyer, /const landRequest = \["أرض","أرض مباني","أرض زراعية","مزرعة"\]/);
assert.match(buyer, /const broadRequest = \["أي نوع","عقار استثماري"\]/);

console.log(`PASS: all ${uiTypes.length} buyer preference UI types are accepted by the migration; legacy land value retained.`);
