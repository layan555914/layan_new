import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const SUPABASE = "https://wisnmlbefdrkcbbqvdlg.supabase.co";
const ADMIN_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

async function mockAdminContent(page) {
  const mockState = { companyRpcReads: 0, directCompanyReads: 0, saveCalls: [] };
  const referenceNow = await page.evaluate(() => Date.now());
  const oneDay = 24 * 60 * 60 * 1000;
  const company = [{
    id: "company-1", company_name: "البناء العربي استار", category: "مقاولات",
    status: "active", created_at: "2026-11-28T10:00:00Z"
  }];
  const user = {
    id: ADMIN_ID,
    email: "visual-review@example.invalid",
    email_confirmed_at: "2026-11-01T00:00:00Z",
    app_metadata: {},
    user_metadata: {}
  };
  const reply = (route, body, status = 200) => route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body)
  });
  const property = [
    {
      id: 1101, title: "شقة للبيع في الهلالي – أسيوط", city: "مدينة أسيوط",
      area: "الهلالي", status: "available", created_at: "2026-11-30T10:00:00Z",
      is_featured: false, featured_until: null
    },
    {
      id: 1102, title: "شقة للبيع في الجمهورية – أسيوط", city: "مدينة أسيوط",
      area: "الجمهورية", status: "available", created_at: "2026-11-29T10:00:00Z",
      is_featured: false, featured_until: null
    }
  ];
  const service = [{
    id: 2101, title: "خدمات تشطيب ودهانات", category: "تشطيبات",
    city: "أسيوط", area: "الهلالي", status: "approved",
    created_at: "2026-11-29T10:00:00Z", is_featured: false, featured_until: null
  }];
  const placements = [
    { placement_key: "home_properties", property_offer_id: 1101, sort_order: 1, is_active: true, starts_at: null, ends_at: null, is_highlighted: false, highlight_until: null },
    { placement_key: "home_properties", property_offer_id: 1102, sort_order: 1, is_active: true, starts_at: null, ends_at: null, is_highlighted: false, highlight_until: null },
    { placement_key: "featured_properties", property_offer_id: 1101, sort_order: 1, is_active: true, starts_at: null, ends_at: new Date(referenceNow - oneDay).toISOString(), is_highlighted: true, highlight_until: null },
    { placement_key: "offers", property_offer_id: 1101, sort_order: 2, is_active: true, starts_at: new Date(referenceNow + oneDay).toISOString(), ends_at: new Date(referenceNow + oneDay * 2).toISOString(), is_highlighted: false, highlight_until: null },
    { placement_key: "offers", property_offer_id: 1102, sort_order: 10, is_active: true, starts_at: null, ends_at: null, is_highlighted: false, highlight_until: null },
    { placement_key: "marketplace", marketplace_listing_id: 2101, sort_order: 2, is_active: true, starts_at: null, ends_at: null, is_highlighted: false, highlight_until: null },
    { placement_key: "featured_services", marketplace_listing_id: 2101, sort_order: 1, is_active: true, starts_at: null, ends_at: null, is_highlighted: true, highlight_until: null },
    { placement_key: "company_directory", company_profile_id: "company-1", sort_order: 1, is_active: true, starts_at: null, ends_at: null, is_highlighted: false, highlight_until: null },
    { placement_key: "company_directory", directory_entity_id: "entity-1", sort_order: 2, is_active: true, starts_at: null, ends_at: null, is_highlighted: false, highlight_until: null }
  ];

  await page.route(SUPABASE + "/**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method();

    if (pathname === "/auth/v1/otp") return reply(route, {});
    if (pathname === "/auth/v1/verify") return reply(route, {
      access_token: "visual-review-token",
      refresh_token: "visual-review-refresh",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user
    });
    if (pathname === "/auth/v1/user") return reply(route, user);
    if (pathname.startsWith("/auth/v1/")) return reply(route, {});

    if (pathname.startsWith("/rest/v1/rpc/")) {
      const rpc = pathname.split("/").pop();
      if (rpc === "layan_is_admin") return reply(route, true);
      if (rpc === "layan_admin_activity_summary") {
        return reply(route, { visitors: 0, visits: 0, contacts: 0, new_users: 0, by_region: [], by_page: [], top_listings: [], by_day: [] });
      }
      if (rpc === "layan_admin_company_profiles_for_placements") {
        mockState.companyRpcReads += 1;
        return reply(route, company);
      }
      if (rpc === "admin_save_content_placements") {
        const payload = req.postDataJSON();
        const field = {
          property_offer: "property_offer_id",
          marketplace_listing: "marketplace_listing_id",
          company_profile: "company_profile_id",
          directory_entity: "directory_entity_id",
          directory_project: "directory_project_id",
          directory_area: "directory_area_id",
          directory_opportunity: "directory_opportunity_id"
        }[payload.p_content_type];
        mockState.saveCalls.push(payload);
        placements.forEach(row => {
          if (String(row[field]) === String(payload.p_content_id)) row.is_active = false;
        });
        for (const item of payload.p_placements) {
          let row = placements.find(candidate =>
            String(candidate[field]) === String(payload.p_content_id) &&
            candidate.placement_key === item.placement_key
          );
          if (row) Object.assign(row, item);
          else placements.push({ [field]: payload.p_content_id, ...item });
        }
        return reply(route, 1);
      }
      return reply(route, []);
    }

    if (pathname === "/rest/v1/property_offers" && method === "GET") return reply(route, property);
    if (pathname === "/rest/v1/marketplace_listings" && method === "GET") return reply(route, service);
    if (pathname === "/rest/v1/company_profiles" && method === "GET") {
      mockState.directCompanyReads += 1;
      return reply(route, { message: "Direct company profile reads are not allowed in the admin placement workspace." }, 403);
    }
    if (pathname === "/rest/v1/directory_entities" && method === "GET") {
      return reply(route, [{ id: "entity-1", name_ar: "شركة أسيوط العقارية", entity_type: "brokerage", service_category: "real_estate_marketing", marketplace_category: null, verification_status: "published", public_visible: true, created_at: "2026-11-27T10:00:00Z" }]);
    }
    if (pathname === "/rest/v1/directory_projects" && method === "GET") {
      return reply(route, [{ id: "project-1", name_ar: "مشروع اختبار المعاينة", project_type: "residential", verification_status: "published", public_visible: true, created_at: "2026-11-26T10:00:00Z" }]);
    }
    if (pathname === "/rest/v1/directory_areas" && method === "GET") {
      return reply(route, [{ id: "area-1", name_ar: "الهلالي", area_type: "district", verification_status: "published", public_visible: true, is_active: true, created_at: "2026-11-25T10:00:00Z" }]);
    }
    if (pathname === "/rest/v1/directory_opportunities" && method === "GET") {
      return reply(route, [{ id: "opportunity-1", name_ar: "فرصة عقارية تجريبية", opportunity_type: "offering", announcement_date: "2026-11-24", verification_status: "published", public_visible: true, created_at: "2026-11-24T10:00:00Z" }]);
    }
    if (pathname === "/rest/v1/content_placements" && method === "GET") return reply(route, placements);
    if (pathname === "/rest/v1/supplier_ads" && method === "GET") {
      return reply(route, [{ id: "supplier-1", business_name: "إعلان تجريبي", title: "خدمات عقارية", category: "تسويق عقاري", status: "active", placement_keys: ["home", "featured"], placement_order: { home: 1, featured: 2 }, starts_at: null, ends_at: null, created_at: "2026-11-23T10:00:00Z" }]);
    }
    if (pathname === "/rest/v1/platform_sponsors" && method === "GET") {
      return reply(route, [{ id: "sponsor-1", name: "راعٍ تجريبي", tier: "official", sort_order: 1, is_active: true, starts_at: null, ends_at: null, created_at: "2026-11-22T10:00:00Z" }]);
    }

    if (method === "GET") return reply(route, []);
    return route.fulfill({ status: 204, body: "" });
  });
  mockState.placements = placements;
  return mockState;
}

test("capture unified content-control admin screen for visual review", async ({ page }, testInfo) => {
  const mockState = await mockAdminContent(page);
  await page.goto("/admin.html");
  await expect(page.locator("#adminConsole")).toBeHidden();

  await page.locator("#adminEmail").fill("visual-review@example.invalid");
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminOtpCode")).toBeVisible();
  await page.locator("#adminOtpCode").fill("123456");
  await page.locator("#adminLoginSubmit").click();

  await expect(page.locator("#adminConsole")).toBeVisible();
  await page.locator("[data-view='published']").click();
  await expect(page.locator("#secContentPlacements")).toBeVisible();
  await expect(page.locator("#contentPlacementsStatus")).toContainText("تم تحميل المحتوى المنشور");
  await expect(page.locator("#contentPlacementsList [data-cp-card]")).toHaveCount(8);
  await expect(page.locator("#contentPlacementsList [data-cp-supplier]")).toHaveCount(1);
  await expect(page.locator("#contentPlacementsList [data-cp-sponsor]")).toHaveCount(1);
  await expect.poll(() => mockState.companyRpcReads).toBeGreaterThan(0);
  expect(mockState.directCompanyReads).toBe(0);
  await expect(page.locator("#contentPlacementsSummary > div").nth(3).locator("strong")).toHaveText("7");

  const homeOrder1101 = page.locator('[data-cp-card][data-id="1101"] [data-cp-slot="home_properties"] [data-cp-order]');
  const homeOrder1102 = page.locator('[data-cp-card][data-id="1102"] [data-cp-slot="home_properties"] [data-cp-order]');
  const offersOrder1101 = page.locator('[data-cp-card][data-id="1101"] [data-cp-slot="offers"] [data-cp-order]');
  const offersOrder1102 = page.locator('[data-cp-card][data-id="1102"] [data-cp-slot="offers"] [data-cp-order]');
  await expect(homeOrder1101).toHaveValue("1");
  await expect(homeOrder1102).toHaveValue("2");
  await expect(offersOrder1101).toHaveValue("1");
  await expect(offersOrder1102).toHaveValue("1"); // future-scheduled placements do not consume an active position

  await homeOrder1102.fill("1");
  await page.locator('[data-cp-card][data-id="1102"] [data-cp-save]').click();
  await expect.poll(() => mockState.saveCalls.length).toBe(1);
  expect(mockState.saveCalls[0].p_content_id).toBe("1102");
  expect(mockState.saveCalls[0].p_placements.find(item => item.placement_key === "home_properties").sort_order).toBe(0);
  expect(mockState.placements.find(row => row.property_offer_id === 1101 && row.placement_key === "home_properties").sort_order).toBe(1);
  await expect(page.locator('[data-cp-card][data-id="1102"] [data-cp-card-feedback]')).toContainText("تم الحفظ بنجاح");
  await expect(page.locator('[data-cp-card][data-id="1102"] [data-cp-slot="home_properties"] [data-cp-order]')).toHaveValue("1");
  await expect(page.locator('[data-cp-card][data-id="1101"] [data-cp-slot="home_properties"] [data-cp-order]')).toHaveValue("2");
  await expect(page.locator('[data-cp-card][data-id="1101"] [data-cp-slot="offers"] [data-cp-order]')).toHaveValue("1");
  await expect(page.locator('[data-cp-card][data-id="1102"] [data-cp-slot="offers"] [data-cp-order]')).toHaveValue("1");

  const output = path.join(process.cwd(), "test-results", "visual-review");
  await fs.mkdir(output, { recursive: true });
  await page.screenshot({
    path: path.join(output, `admin-content-control-${testInfo.project.name}.png`),
    fullPage: true
  });
});
