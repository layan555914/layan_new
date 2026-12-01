import { test, expect } from "@playwright/test";

const ENTITY_ID = "c1111111-1111-4111-8111-111111111301";
const PROJECT_ID = "d2222222-2222-4222-8222-222222222222";
const ENTITY = {
  id: ENTITY_ID,
  name_ar: "شركة اختبار التطوير",
  entity_type: "developer",
  service_category: "real_estate_development",
  description: "ملف مطور عقاري منشور للاختبار.",
  public_phone: "01012345678",
  public_services: [],
  public_gallery_urls: [],
  representative_verified_at: "2026-11-17T10:00:00Z",
  public_visible: true,
  verification_status: "published"
};
const PROJECT = {
  id: PROJECT_ID,
  name_ar: "مشروع النخيل للاختبار",
  project_type: "residential",
  project_status: "under_construction",
  public_visible: true,
  verification_status: "published"
};
const reply = (route, body, status = 200) => route.fulfill({
  status, contentType: "application/json", body: JSON.stringify(body)
});

test("published projects remain visible while company users cannot manage projects, units or media", async ({ page }) => {
  await page.route("**/rest/v1/**", async route => {
    const table = new URL(route.request().url()).pathname.split("/").pop();
    if (table === "directory_entities") return reply(route, [ENTITY]);
    if (table === "directory_entity_sources" || table === "directory_sources") return reply(route, []);
    if (table === "directory_project_entities") return reply(route, [{ project_id: PROJECT_ID, relation_type: "developer" }]);
    if (table === "directory_projects") return reply(route, [PROJECT]);
    if (table === "directory_media_assets" || table === "marketplace_listing_provider_links" || table === "marketplace_listings") return reply(route, []);
    return reply(route, []);
  });

  await page.goto("/company.html?entity_id=" + ENTITY_ID);
  await expect(page.locator("#companyProfileRoot h1")).toHaveText(ENTITY.name_ar);
  await expect(page.locator(".company-linked-projects")).toContainText(PROJECT.name_ar);
  await expect(page.locator(".company-profile-managed-project-tools")).toHaveCount(0);
  await expect(page.locator(".company-manager-panel")).toHaveCount(0);
  await expect(page.locator("#companyProfileProjectManagementRoot")).toHaveCount(0);
  await expect(page.locator("#companyProfileProjectUnitsRoot")).toHaveCount(0);
  await expect(page.locator(".directory-media-upload-form")).toHaveCount(0);
  await expect(page.locator("#companyClaimForm")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "تواصل مع إدارة أسيوط عقار" }).first()).toBeVisible();
});
