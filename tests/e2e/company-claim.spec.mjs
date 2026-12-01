import { test, expect } from "@playwright/test";

const SUPABASE = "https://wisnmlbefdrkcbbqvdlg.supabase.co";
const ENTITY_ID = "c1111111-1111-4111-8111-111111111301";
const ENTITY = {
  id: ENTITY_ID,
  name_ar: "شركة اختبار إدارة الملفات",
  name_en: "Admin-managed company test",
  entity_type: "developer",
  service_category: "real_estate_development",
  description: "سجل شركة تجريبي لاختبار ظهور ملف الشركة للزوار.",
  website_url: null,
  public_phone: "01012345678",
  public_email: null,
  public_address: "أسيوط",
  public_whatsapp: null,
  public_logo_url: null,
  public_services: [],
  public_gallery_urls: [],
  public_business_hours: null,
  public_coverage_areas: [],
  primary_area_id: null,
  latitude: null,
  longitude: null,
  verification_status: "published",
  public_visible: true,
  representative_verified_at: "2026-11-17T10:00:00Z"
};

async function installProfileMocks(page, { legacy = false } = {}) {
  await page.route("**/config.js*", route => route.fulfill({
    status: 200,
    contentType: "application/javascript",
    body: 'window.LAYAN_CONFIG = { SUPABASE_URL: "' + SUPABASE + '", SUPABASE_PUBLISHABLE_KEY: "test-key" };'
  }));
  await page.route(SUPABASE + "/rest/v1/**", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const json = data => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
    if (path.endsWith("/directory_entities")) return json([ENTITY]);
    if (path.endsWith("/company_profiles_public") && legacy) return json([{
      id: ENTITY_ID,
      company_name: ENTITY.name_ar,
      category: "شركات التطوير العقاري",
      description: ENTITY.description,
      services: [],
      city: "أسيوط",
      logo_url: null,
      address: "أسيوط",
      phone: "01012345678",
      whatsapp: null,
      website: null,
      gallery_urls: [],
      projects: [],
      representative_verified_at: "2026-11-17T10:00:00Z"
    }]);
    return json([]);
  });
}

test("public directory profile shows contact with administration and no claim controls", async ({ page }) => {
  await installProfileMocks(page);
  await page.goto("/company.html?entity_id=" + ENTITY_ID);

  await expect(page.locator("#companyProfileRoot h1")).toHaveText(ENTITY.name_ar);
  const contact = page.getByRole("link", { name: "تواصل مع إدارة أسيوط عقار" });
  await expect(contact).toBeVisible();
  await expect(contact).toHaveAttribute("href", /wa\.me\/201007044265\?text=/);
  await expect(page.locator("#companyClaimOpen")).toHaveCount(0);
  await expect(page.locator("#companyClaimDialog")).toHaveCount(0);
  await expect(page.locator(".company-manager-panel")).toHaveCount(0);
  await expect(page.getByText("استلم ملفك مجانًا")).toHaveCount(0);
});

test("verified former representatives still see a read-only public profile", async ({ page }) => {
  await installProfileMocks(page);
  await page.goto("/company.html?entity_id=" + ENTITY_ID);

  await expect(page.getByRole("link", { name: "تواصل مع إدارة أسيوط عقار" })).toBeVisible();
  await expect(page.locator(".company-manager-panel")).toHaveCount(0);
  await expect(page.locator(".directory-media-manager")).toHaveCount(0);
  await expect(page.locator("#companyClaimForm")).toHaveCount(0);
});

test("legacy approved company profile remains public but has no owner editor", async ({ page }) => {
  await installProfileMocks(page, { legacy: true });
  await page.goto("/company.html?id=" + ENTITY_ID);

  await expect(page.locator("#companyProfileRoot h1")).toHaveText(ENTITY.name_ar);
  await expect(page.getByRole("link", { name: "تواصل مع إدارة أسيوط عقار" })).toBeVisible();
  await expect(page.locator(".company-manager-panel")).toHaveCount(0);
  await expect(page.locator("#companyProfileManagerDirectForm")).toHaveCount(0);
});
