import { test, expect } from "@playwright/test";

const ENTITY_ID = "c1111111-1111-4111-8111-111111111401";
const ENTITY = {
  id: ENTITY_ID,
  name_ar: "شركة اختبار خدمات التشطيب",
  name_en: "Service Provider Test",
  entity_type: "other",
  service_category: "building_materials",
  description: "ملف تجريبي لخدمات مواد البناء والتشطيب.",
  website_url: "https://service-provider.example.invalid",
  public_phone: "01012345678",
  public_whatsapp: "01012345678",
  public_email: "service-provider@example.invalid",
  public_address: "شارع الجمهورية، أسيوط",
  public_logo_url: null,
  public_services: ["سيراميك", "أدوات صحية"],
  public_gallery_urls: [],
  public_business_hours: "من 10 صباحًا إلى 10 مساءً",
  public_coverage_areas: ["مدينة أسيوط"],
  primary_area_id: null,
  representative_verified_at: null,
  verification_status: "published",
  public_visible: true
};
const reply = (route, body, status = 200) => route.fulfill({
  status, contentType: "application/json", body: JSON.stringify(body)
});

test("marketplace displays approved service provider profiles separately from submitted service ads", async ({ page }) => {
  const serviceAd = {
    id: "ad-service-test-1",
    category: "مواد البناء والتشطيب",
    listing_type: "خدمة",
    title: "إعلان اختبار توريد مواد بناء",
    description: "إعلان مستقل أرسله مقدم خدمة.",
    city: "مدينة أسيوط",
    area: "شرق أسيوط",
    price: null,
    price_period: null,
    contact_phone: "01012345678",
    whatsapp: "01012345678",
    image_urls: [],
    details: {},
    latitude: null,
    longitude: null,
    created_at: "2026-11-14T08:00:00Z",
    is_featured: false
  };
  await page.route("**/rest/v1/**", async route => {
    const table = new URL(route.request().url()).pathname.split("/").pop();
    if (table === "marketplace_categories") return reply(route, []);
    if (table === "directory_entities") return reply(route, [ENTITY]);
    if (table === "marketplace_listings") return reply(route, [serviceAd]);
    return reply(route, []);
  });
  await page.goto("/marketplace.html");
  const profiles = page.locator("#marketplaceServiceProfiles .mk-profile-card");
  const ads = page.locator("#marketplaceListings .mk-card");
  await expect(profiles).toHaveCount(1);
  await expect(profiles).toContainText(ENTITY.name_ar);
  await expect(profiles).toHaveAttribute("href", "./company.html?entity_id=" + ENTITY_ID);
  await expect(ads).toHaveCount(1);
  await expect(ads).toContainText(serviceAd.title);
  await expect(page.locator("#marketplaceServiceProfiles")).not.toContainText(serviceAd.title);
});

test("service provider profiles retain public contact details but no owner editing or upload controls", async ({ page }) => {
  await page.route("**/rest/v1/**", async route => {
    const table = new URL(route.request().url()).pathname.split("/").pop();
    if (table === "directory_entities") return reply(route, [ENTITY]);
    if (table === "directory_entity_sources" || table === "directory_sources") return reply(route, []);
    if (table === "directory_project_entities" || table === "directory_projects") return reply(route, []);
    if (table === "marketplace_listing_provider_links" || table === "marketplace_listings") return reply(route, []);
    return reply(route, []);
  });
  await page.goto("/company.html?entity_id=" + ENTITY_ID);
  await expect(page.locator("#companyProfileRoot h1")).toHaveText(ENTITY.name_ar);
  await expect(page.locator("#companyProfileRoot")).toContainText("سيراميك");
  await expect(page.locator(".company-manager-panel")).toHaveCount(0);
  await expect(page.locator(".directory-media-upload-form")).toHaveCount(0);
  await expect(page.locator("#companyClaimForm")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "تواصل مع إدارة أسيوط عقار" }).first()).toBeVisible();
});

