import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const migration = read("supabase/migrations/20261202113521_unified_content_placements.sql");
const companyPlacementRead = read("supabase/migrations/20261202184500_admin_company_placements_read_rpc.sql");
const helper = read("content-placements.js");
const adminHtml = read("admin.html");
const adminJs = read("admin-content-placements.js");
const adminOrder = read("admin-content-placement-order.js");
const adminCss = read("admin-content-placements.css");
const workflow = read(".github/workflows/validate-static.yml");

const requiredKeys = [
  "home_properties", "offers", "marketplace", "featured_properties", "featured_services",
  "company_directory", "marketplace_profiles", "directory_entities", "directory_projects",
  "directory_areas", "directory_opportunities"
];
for (const key of requiredKeys) {
  assert.ok(migration.includes("'" + key + "'"), "migration must support placement " + key);
}
for (const table of [
  "property_offers", "marketplace_listings", "company_profiles", "directory_entities",
  "directory_projects", "directory_areas", "directory_opportunities"
]) {
  assert.ok(migration.includes("references public." + table), "typed FK must protect " + table);
  assert.ok(migration.includes("public." + table), "migration must handle " + table);
}
assert.ok(migration.includes("content_placements_exactly_one_target"), "exactly one typed content target is required");
assert.ok(migration.includes("num_nonnulls("), "exactly-one target constraint must be enforced");
assert.ok(migration.includes("content_placements_target_placement_match"), "target type and placement key must match");
assert.ok(migration.includes("create unique index if not exists content_placements_property_offer_key"), "property placement must be unique");
assert.ok(migration.includes("create unique index if not exists content_placements_marketplace_listing_key"), "marketplace placement must be unique");
assert.ok(migration.includes("create unique index if not exists content_placements_directory_entity_key"), "directory entity placement must be unique");
assert.ok(migration.includes("alter table public.content_placements enable row level security"), "RLS must be enabled");
assert.ok(migration.includes("create policy content_placements_public_read"), "public read policy must exist");
assert.ok(migration.includes("create policy content_placements_admin_all"), "admin-only write policy must exist");
assert.ok(migration.includes("private.layan_is_admin()"), "admin RLS and RPC must enforce server-side admin status");
assert.ok(migration.includes("security invoker\nset search_path = ''\nas $$"), "save RPC must run as invoker with an empty search_path");
assert.ok(migration.includes("create or replace function public.admin_save_content_placements"), "admin save RPC is required");
assert.ok(migration.includes("grant execute on function public.admin_save_content_placements(text, text, jsonb) to authenticated"), "only authenticated admins can invoke the protected RPC");
assert.ok(migration.includes("revoke all on table public.content_placements from public, anon, authenticated"), "all inherited public and anonymous table privileges must be revoked");
assert.ok(migration.includes("grant select (\n  placement_key"), "public select must be column-limited");
const publicGrant = migration.slice(migration.indexOf("grant select ("), migration.indexOf(") on table public.content_placements"));
assert.doesNotMatch(publicGrant, /created_by|created_at|owner_id/i, "public placement metadata must not expose actor or private fields");
assert.ok(migration.includes("update public.content_placements\n    set is_active = false"), "removing a slot must retain an inactive tombstone");
assert.ok(migration.includes("on conflict (property_offer_id, placement_key) where property_offer_id is not null\n      do update set"), "admin save must upsert selected property slots");
assert.ok(migration.includes("on conflict (directory_entity_id, placement_key) where directory_entity_id is not null\n      do update set"), "admin save must upsert selected directory slots");
assert.ok(migration.includes("content_placements_seed_defaults"), "publication triggers must seed default placements");
assert.ok(migration.includes("where status = 'available'"), "property backfill must preserve public status filtering");
assert.ok(migration.includes("where status = 'approved'"), "marketplace backfill must preserve approved status filtering");
assert.ok(migration.includes("where public_visible = true and verification_status = 'published'"), "directory backfill must preserve published visibility");
assert.doesNotMatch(migration, /create table[^;]*(supplier_ads|platform_sponsors)/is, "legacy sponsored ads and sponsors tables must not be replaced");

assert.ok(adminHtml.includes('id="secContentPlacements"'), "unified content workspace must be inside the admin published view");
assert.ok(adminHtml.includes('id="contentPlacementsList"'), "admin content list must be wired");
assert.ok(adminHtml.includes("admin-content-placements.js?v=20261231-expiry-aware-order-1"), "admin content JS must be wired");
assert.ok(adminHtml.includes("admin-content-placements.css?v=20261225-auto-reindex-1"), "admin content CSS must be wired");
assert.ok(companyPlacementRead.includes("create or replace function private.layan_admin_company_profiles_for_placements"), "elevated company placement reader must stay in the private schema");
assert.ok(companyPlacementRead.includes("create or replace function public.layan_admin_company_profiles_for_placements"), "company placement reads must expose a public RPC facade");
assert.ok(companyPlacementRead.includes("security definer") && companyPlacementRead.includes("security invoker"), "private helper must be SECURITY DEFINER and public facade SECURITY INVOKER");
assert.ok(companyPlacementRead.includes("auth.uid() is null or not private.layan_is_admin()"), "company placement RPC must reject non-admin sessions");
assert.ok(companyPlacementRead.includes("returns table (") && companyPlacementRead.includes("company_name text"), "company placement RPC must return a narrow typed projection");
assert.ok(companyPlacementRead.includes("revoke all on function private.layan_admin_company_profiles_for_placements() from public, anon, authenticated"), "private helper must revoke default/public execution");
assert.ok(companyPlacementRead.includes("grant execute on function private.layan_admin_company_profiles_for_placements() to authenticated"), "only authenticated sessions may attempt the admin-guarded private helper");
assert.ok(companyPlacementRead.includes("revoke all on function public.layan_admin_company_profiles_for_placements() from public, anon, authenticated"), "public facade must revoke default/public execution");
assert.ok(companyPlacementRead.includes("grant execute on function public.layan_admin_company_profiles_for_placements() to authenticated"), "only authenticated sessions may invoke the public facade");
assert.doesNotMatch(companyPlacementRead, /create or replace function public\.layan_admin_company_profiles_for_placements\(\)[\s\S]*?security definer/i, "public facade must not run as SECURITY DEFINER");
assert.doesNotMatch(companyPlacementRead, /grant select\s*(?:\([^)]*\)\s*)?on table public\.company_profiles to (?:anon|authenticated)/i, "fix must not grant browser roles direct table access");
assert.ok(adminJs.includes("rpc/layan_admin_company_profiles_for_placements"), "admin placement list must use the scoped company-profile RPC");
assert.ok(adminJs.includes('type === "company_profile"') && adminJs.includes('method: "POST", body: "{}"'), "company placement RPC must be invoked with POST");
assert.ok(adminJs.includes('rpc/admin_save_content_placements'), "organic content writes must use the protected RPC");
assert.ok(adminJs.includes('const featuredSlot = key.startsWith("featured_")'), "featured slots must be inherently highlighted in the admin UI");
assert.ok(adminJs.includes('slot.dataset.cpSlot.startsWith("featured_") || !!slot.querySelector("[data-cp-highlight]")?.checked'), "featured placements must always save the highlighted flag");
assert.ok(adminJs.includes("supplier_ads?id=eq."), "supplier placement adapter must preserve supplier_ads");
assert.ok(adminJs.includes("platform_sponsors?id=eq."), "sponsor adapter must preserve platform_sponsors");
assert.ok(adminJs.includes("placement_keys: keys, placement_order: order"), "supplier placements and per-slot orders must remain in their existing columns");
assert.ok(adminCss.includes("@media(max-width:520px)"), "admin workspace must have a mobile layout");
assert.doesNotMatch(adminJs, /service_role|SUPABASE_SERVICE_ROLE/i, "admin browser code must not use service-role credentials");

for (const page of ["index.html", "offers.html", "marketplace.html", "companies.html", "directory.html", "featured.html"]) {
  assert.ok(read(page).includes("content-placements.js?v=20261229-expiry-fallback-2"), page + " must load public placement ordering");
}
const app = read("app.js");
const marketplace = read("marketplace.js");
const companies = read("companies.js");
const directory = read("directory.js");
const featuredPageSource = read("featured.js");
const featuredHtml = read("featured.html");
assert.ok(app.includes('sortRows(placementKey, "property_offer", offers)'), "home and offers must use independent placement keys");
assert.ok(app.includes("__content_placement_rank"), "default property rendering must preserve administrator order after filtering");
const defaultSortBlock = app.slice(app.indexOf('if (sort === "newest")'), app.indexOf('if (sort === "price-asc"'));
assert.ok(defaultSortBlock.indexOf("aAdminRank") >= 0 &&
  defaultSortBlock.indexOf("aAdminRank") < defaultSortBlock.indexOf("featuredOrder"),
  "the saved admin sequence must decide the default order for ordinary and featured properties alike");
assert.ok(adminJs.includes('row.placement_key !== key || !isPlacementCurrent(row)') &&
  adminJs.includes("highlightExpired") &&
  adminJs.includes("selectedIsCurrent"),
  "the admin editor must count only active, non-expired placements and reindex when a slot enters or leaves the active sequence");
assert.ok(marketplace.includes('sortRows("marketplace","marketplace_listing",listings)'), "marketplace listing order must be admin-controlled");
assert.ok(marketplace.includes('sortRows("marketplace_profiles","directory_entity",rows)'), "service provider profile order must be admin-controlled");
assert.ok(companies.includes('sortMixedCached("company_directory"'), "owner and directory company profiles must share one ordered sequence");
assert.ok(directory.includes('sortRows("directory_projects","directory_project",d.projects)'), "project order must be admin-controlled");
assert.ok(directory.includes('sortRows("directory_areas","directory_area",d.areas)'), "area order must be admin-controlled");
assert.ok(directory.includes('sortRows("directory_opportunities","directory_opportunity",d.opportunities)'), "opportunity order must be admin-controlled");
assert.ok(featuredPageSource.includes('featuredRows("featured_properties", "property_offer", candidates)'), "featured property page must use the dedicated placement");
assert.ok(helper.includes("placementPositions") && helper.includes("placementIndex"),
  "public placement consumers must use the same deterministic tie ordering as admin");
assert.ok(featuredPageSource.includes('featuredRows("featured_services", "marketplace_listing", candidates)'), "featured services page must use the dedicated placement");
assert.doesNotMatch(featuredPageSource, /SERVICE_CATEGORIES/, "all approved service categories must be eligible for admin featured placement");
assert.ok(featuredHtml.includes("./featured.js?v=20261215-compact-badge-1"), "featured page must load the refreshed featured-card script after badge changes");
const sw = read("sw.js");
assert.ok(sw.includes("asyut-aqar-shell-v226-admin-order-sync-20261231") &&
  sw.includes("./admin-guest-intake.js?v=20261215-admin-guest-intake-live-counter-1"),
  "service worker cache must retain guest service intake assets in the refreshed PWA shell");
assert.ok(sw.includes("content-placements.js?v=20261229-expiry-fallback-2") &&
  sw.includes("admin-content-placement-order.js?v=20261225-auto-reindex-1"),
  "public and admin placement ordering helpers must be cached");

const rowsBySlot = {
  home_properties: [
    { placement_key: "home_properties", property_offer_id: 1, sort_order: 20, is_active: true },
    { placement_key: "home_properties", property_offer_id: 2, sort_order: 10, is_active: true },
    { placement_key: "home_properties", property_offer_id: 3, sort_order: 0, is_active: false },
    { placement_key: "home_properties", property_offer_id: 4, sort_order: -1, is_active: true, starts_at: "2999-01-01T00:00:00Z" },
    { placement_key: "home_properties", property_offer_id: 5, sort_order: -2, is_active: true, ends_at: "2000-01-01T00:00:00Z", is_highlighted: true, highlight_until: "2999-01-01T00:00:00Z" },
    { placement_key: "home_properties", property_offer_id: 6, sort_order: -3, is_active: true, ends_at: "2999-01-01T00:00:00Z", is_highlighted: true, highlight_until: "2000-01-01T00:00:00Z" }
  ],
  featured_properties: [
    { placement_key: "featured_properties", property_offer_id: 3, sort_order: 0, is_active: true, is_highlighted: true },
    { placement_key: "featured_properties", property_offer_id: 2, sort_order: 1, is_active: true, is_highlighted: true },
    { placement_key: "featured_properties", property_offer_id: 1, sort_order: 2, is_active: false, is_highlighted: true },
    { placement_key: "featured_properties", property_offer_id: 4, sort_order: 3, is_active: true, ends_at: "2999-01-01T00:00:00Z", is_highlighted: true, highlight_until: "2000-01-01T00:00:00Z" }
  ],
  featured_services: [
    { placement_key: "featured_services", marketplace_listing_id: "service-b", sort_order: 4, is_active: true, is_highlighted: true },
    { placement_key: "featured_services", marketplace_listing_id: "service-a", sort_order: 0, is_active: true, is_highlighted: true }
  ],
  company_directory: [
    { placement_key: "company_directory", company_profile_id: "company-b", sort_order: 1, is_active: true },
    { placement_key: "company_directory", directory_entity_id: "entity-a", sort_order: 0, is_active: true },
    { placement_key: "company_directory", company_profile_id: "company-expired", sort_order: -1, is_active: true, ends_at: "2000-01-01T00:00:00Z", is_highlighted: true, highlight_until: "2999-01-01T00:00:00Z" }
  ]
};
const requestedUrls = [];
const context = {
  window: {
    LAYAN_CONFIG: {
      SUPABASE_URL: "https://test-project.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "test-public-key"
    }
  },
  fetch: async url => {
    requestedUrls.push(String(url));
    const match = String(url).match(/placement_key=eq\.([^&]+)/);
    const key = match ? decodeURIComponent(match[1]) : "";
    return {
      ok: true,
      status: 200,
      json: async () => rowsBySlot[key] || [],
      text: async () => ""
    };
  }
};
vm.runInNewContext(helper, context, { timeout: 1000 });
const api = context.window.AsyutContentPlacements;
assert.ok(api, "public placement helper must expose its API");

const ordered = await api.sortRows("home_properties", "property_offer", [
  { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5, is_featured: true, featured_until: "2999-01-01T00:00:00Z" }, { id: 6 }
]);
assert.deepEqual(Array.from(ordered, row => row.id), [2, 1, 3, 4, 5, 6],
  "only active placements may reorder listings; inactive, scheduled and expired placements must fall back to ordinary order without hiding content");
assert.deepEqual(Array.from(ordered, row => row.__content_placement_rank), [0, 1, 2, 3, 4, 5],
  "all retained items must carry a stable display rank after placement fallback");
assert.equal(ordered.find(row => row.id === 5).is_featured, false,
  "an expired placement must remove its featured badge even when the source row still carries a stale featured flag");
assert.equal(ordered.find(row => row.id === 5).featured_until, null,
  "an expired placement must clear stale featured expiry metadata");
assert.equal(ordered.find(row => row.id === 6).is_featured, false,
  "when the highlight-only end date passes, the listing must return to ordinary ordering even if its visibility window is still open");
const expiredFeaturedSlot = await api.sortRows("featured_properties", "property_offer", [
  { id: 4, is_featured: true, featured_until: "2999-01-01T00:00:00Z" }
]);
assert.deepEqual(Array.from(expiredFeaturedSlot, row => row.id), [4],
  "an expired featured slot must not hide its underlying listing");
assert.equal(expiredFeaturedSlot[0].is_featured, false,
  "an expired featured slot must never force a stale featured badge from the slot name");

const formerlyHidden = await api.sortRows("home_properties", "property_offer", [
  { id: 3, is_featured: true, featured_until: "2999-01-01T00:00:00Z" }
]);
assert.deepEqual(Array.from(formerlyHidden, row => row.id), [3],
  "a listing with a disabled placement must remain visible in the ordinary listing feed");
assert.equal(formerlyHidden[0].is_featured, false,
  "disabled placements must not leave stale featured badges on ordinary listing cards");

const featured = await api.featuredRows("featured_properties", "property_offer", [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]);
assert.deepEqual(Array.from(featured, row => row.id), [3, 2],
  "featured page must exclude a placement after its highlight end date, even while its broader visibility window remains open");
assert.equal(featured[0].is_featured, true, "featured placement must decorate the public card");
const featuredServices = await api.featuredRows("featured_services", "marketplace_listing", [{ id: "service-b" }, { id: "service-a" }]);
assert.deepEqual(Array.from(featuredServices, row => row.id), ["service-a", "service-b"], "featured services must follow the administrator's order too");

await api.load("company_directory");
const mixedRows = [
  { id: "company-expired", sourceType: "company_profile", is_featured: true, featured_until: "2999-01-01T00:00:00Z" },
  { id: "company-b", sourceType: "company_profile" },
  { id: "entity-a", sourceType: "directory_entity" },
  { id: "company-c", sourceType: "company_profile" }
];
const mixed = api.sortMixedCached("company_directory", mixedRows,
  row => row.sourceType, row => row.id);
assert.deepEqual(Array.from(mixed, row => row.id),
  ["entity-a", "company-b", "company-expired", "company-c"],
  "mixed company sources must retain expired-slot rows and return them to their original order");
assert.equal(mixed.find(row => row.id === "company-expired").is_featured, false,
  "an expired mixed placement must clear its featured state");
const mixedAsync = await api.sortMixed("company_directory", mixedRows,
  row => row.sourceType, row => row.id);
assert.deepEqual(Array.from(mixedAsync, row => row.id),
  ["entity-a", "company-b", "company-expired", "company-c"],
  "the asynchronous mixed sorter must also retain expired-slot rows");
assert.ok(requestedUrls.every(url => !/created_by|owner_id|service_role/i.test(url)), "public helper requests must not fetch actor IDs or private fields");


const installShellCss = read("assets/theme/install-app.css");
const installNavCss = read("assets/theme/app-install-nav.css");
const homeMobileHeaderCss = read("assets/theme/home-mobile-header-refine.css");
const pwaSource = read("pwa.js");
const siteNavSource = read("site-nav.js");
assert.ok(installShellCss.includes('html[dir="rtl"] header.topbar > .brand-install-group > .install-app-banner') &&
  installShellCss.includes("transform: translateX(-4px) !important") &&
  installNavCss.includes("transform:translateX(-4px)") &&
  homeMobileHeaderCss.includes("transform: translateX(-4px)") &&
  !installNavCss.includes("translateX(8px)") &&
  !homeMobileHeaderCss.includes("translateX(8px)"),
  "The install action must shift slightly left on mobile across shared, information, and homepage headers.");
assert.ok(pwaSource.includes("install-app.css?v=20261221-install-left-1") &&
  siteNavSource.includes("app-install-nav.css") &&
  siteNavSource.includes("v=20261221-install-left-1") &&
  sw.includes("app-install-nav.css?v=20261221-install-left-1") &&
  sw.includes("install-app.css?v=20261221-install-left-1"),
  "The refreshed install alignment styles must be loaded and included in the PWA shell.");


const orderContext = { window: {} };
vm.runInNewContext(adminOrder, orderContext, { timeout: 1000 });
const orderApi = orderContext.window.AsyutContentPlacementOrder;
assert.ok(orderApi, "admin placement order helper must expose its pure ordering API");
const duplicateRanks = [
  { property_offer_id: 101, sort_order: 0 },
  { property_offer_id: 102, sort_order: 0 },
  { property_offer_id: 103, sort_order: 4 }
];
assert.equal(orderApi.positionFor(duplicateRanks, "property_offer_id", 102), 2,
  "duplicate stored ranks must be shown as unique stable one-based positions");
const movedRanks = orderApi.moveToPosition(duplicateRanks, "property_offer_id", 103, 1);
assert.deepEqual(Array.from(movedRanks, item => item.row.property_offer_id), [103, 101, 102],
  "moving a property to position one must shift all other properties down");
assert.deepEqual(Array.from(movedRanks, item => item.sort_order), [0, 1, 2],
  "a moved placement slot must be resequenced without duplicate stored order values");
const removedRanks = orderApi.removeAndReindex(duplicateRanks, "property_offer_id", 101);
assert.deepEqual(Array.from(removedRanks, item => item.row.property_offer_id), [102, 103],
  "removing a property from a slot must close the numbering gap");
assert.deepEqual(Array.from(removedRanks, item => item.sort_order), [0, 1],
  "remaining placements must be resequenced consecutively after removal");

assert.ok(adminJs.includes("organicPlacementRows") &&
  adminJs.includes("organic.some(item") &&
  adminJs.includes(": (currentPosition || 1)"),
  "the admin editor must ignore unpublished orphan rows and default newly selected slots to position one");

assert.ok(adminJs.includes("buildOrganicSaveQueue") &&
  adminJs.includes("placementOrder.moveToPosition") &&
  adminJs.includes("placementOrder.removeAndReindex"),
  "admin placement saves must automatically shift and reindex affected items");
const organicSaveBlock = adminJs.slice(adminJs.indexOf("async function saveOrganic"), adminJs.indexOf("async function saveSupplier"));
assert.ok(organicSaveBlock.includes("for (const payload of queue.payloads)") &&
  !organicSaveBlock.includes("Promise.allSettled") &&
  organicSaveBlock.includes("savedCount += 1") &&
  adminJs.includes("data-cp-card-feedback") &&
  adminJs.includes("تم الحفظ بنجاح"),
  "admin placement saves must serialize affected-item RPCs and report the final result beside the edited card");
assert.ok(adminHtml.includes("admin-content-placement-order.js?v=20261225-auto-reindex-1") &&
  adminHtml.includes("admin-content-placements.js?v=20261231-expiry-aware-order-1"),
  "admin page must load the ordered-position helper before the refreshed editor");
assert.ok(adminCss.includes(".cp-card-feedback.is-success") &&
  adminCss.includes(".cp-card-feedback.is-error"),
  "inline save feedback must have visible success and error states");

console.log("Unified content placement contracts passed.");
