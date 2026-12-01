import { test, expect } from "@playwright/test";

const ENTITY_ID = "c1111111-1111-4111-8111-111111111301";
const ENTITY = {
  id: ENTITY_ID,
  name_ar: "شركة اختبار الإدارة فقط",
  name_en: "Admin Only Test Company",
  entity_type: "developer",
  service_category: "real_estate_development",
  description: "ملف شركة منشور لاختبار صلاحيات الإدارة فقط.",
  website_url: null,
  public_phone: "01012345678",
  public_email: null,
  public_address: "أسيوط",
  public_services: ["تطوير عقاري"],
  public_gallery_urls: [],
  public_coverage_areas: [],
  primary_area_id: null,
  representative_verified_at: null,
  verification_status: "published",
  public_visible: true
};
const reply = (route, body, status = 200) => route.fulfill({
  status, contentType: "application/json", body: JSON.stringify(body)
});

async function mockPublicProfile(page, entity = ENTITY) {
  await page.route("**/rest/v1/**", async route => {
    const table = new URL(route.request().url()).pathname.split("/").pop();
    if (table === "directory_entities") return reply(route, [entity]);
    if (table === "directory_entity_sources" || table === "directory_sources") return reply(route, []);
    if (table === "directory_project_entities" || table === "directory_projects") return reply(route, []);
    if (table === "marketplace_listing_provider_links" || table === "marketplace_listings") return reply(route, []);
    return reply(route, []);
  });
}

test("public company profiles show an admin contact link but no claim or self-management workflow", async ({ page }) => {
  await mockPublicProfile(page);
  await page.goto("/company.html?entity_id=" + ENTITY_ID);

  await expect(page.locator("#companyProfileRoot h1")).toHaveText(ENTITY.name_ar);
  await expect(page.locator("#companyClaimOpen")).toHaveCount(0);
  await expect(page.locator("#companyClaimDialog")).toHaveCount(0);
  await expect(page.locator("#companyClaimForm")).toHaveCount(0);
  await expect(page.locator("#companyManagerDirectForm")).toHaveCount(0);
  await expect(page.locator(".company-manager-panel")).toHaveCount(0);
  await expect(page.locator(".directory-media-upload-form")).toHaveCount(0);

  const contact = page.getByRole("link", { name: "تواصل مع إدارة أسيوط عقار" }).first();
  await expect(contact).toBeVisible();
  await expect(contact).toHaveAttribute("href", /^https:\/\/wa\.me\/201007044265\?text=/);
});

test("service provider profiles use the same admin contact route without a public claim form", async ({ page }) => {
  const service = {
    ...ENTITY,
    id: "d2222222-2222-4222-8222-222222222222",
    name_ar: "مقدم خدمة اختبار",
    entity_type: "other",
    service_category: "building_materials",
    description: "ملف مقدم خدمة منشور."
  };
  await mockPublicProfile(page, service);
  await page.goto("/company.html?entity_id=" + service.id);

  await expect(page.locator("#companyProfileRoot h1")).toHaveText(service.name_ar);
  await expect(page.locator("#companyClaimForm")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "تواصل مع إدارة أسيوط عقار" }).first()).toBeVisible();
});
