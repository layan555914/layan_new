import { test, expect } from "@playwright/test";

const SUPABASE = "https://wisnmlbefdrkcbbqvdlg.supabase.co";
const ADMIN_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const REQUEST_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ENTITY_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const requestRow = {
  id: REQUEST_ID,
  category: "finishing",
  service_type: "تشطيب شقة",
  city: "مدينة أسيوط",
  area: "الهلالي",
  details: {
    area_m2: "120",
    budget: "500000",
    specifications: "تشطيب كامل بمستوى جيد"
  },
  customer_name: "عميل تجربة",
  customer_phone: "01012345678",
  contact_preference: "whatsapp",
  status: "offers_ready",
  admin_notes: null,
  created_at: "2026-11-30T08:00:00.000Z",
  offer_count: 1
};

const offerRow = {
  id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
  provider_name: "Golden Ratio",
  provider_category: "شركة هندسية",
  offer_title: "عرض تشطيب متكامل",
  price_min: 420000,
  price_max: 460000,
  price_note: "السعر النهائي بعد المعاينة",
  estimated_duration: "90 يومًا",
  scope_details: "أعمال الكهرباء والسباكة والمحارة والدهانات والتشطيبات النهائية.",
  referral_terms: "شرط إحالة داخلي: لا يُعرض للعميل",
  provider_contact_private: "PRIVATE-PROVIDER-CONTACT-01099999999",
  status: "draft",
  created_at: "2026-11-30T08:30:00.000Z",
  provider_entity_id: ENTITY_ID
};

const directoryEntity = {
  id: ENTITY_ID,
  name_ar: "Golden Ratio",
  entity_type: "other",
  service_category: "engineering_design",
  verification_status: "published",
  public_visible: true
};

test("admin can compare private service offers and prepare a customer-safe WhatsApp summary", async ({ page }) => {
  const calls = [];
  const user = {
    id: ADMIN_ID,
    email: "service-matching-admin@example.invalid",
    email_confirmed_at: "2026-11-01T00:00:00Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {}
  };
  const reply = (route, body, status = 200) => route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body)
  });

  await page.route(SUPABASE + "/**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();

    if (path === "/auth/v1/otp" && method === "POST") return reply(route, {});
    if (path === "/auth/v1/verify" && method === "POST") return reply(route, {
      access_token: "service-matching-admin-token",
      refresh_token: "service-matching-admin-refresh",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user
    });
    if (path === "/auth/v1/token" && method === "POST") return reply(route, {
      access_token: "service-matching-admin-token",
      refresh_token: "service-matching-admin-refresh",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user
    });
    if (path === "/auth/v1/user" && method === "GET") return reply(route, user);
    if (path.startsWith("/auth/v1/")) return reply(route, {});

    if (path.startsWith("/rest/v1/rpc/")) {
      const name = path.split("/").pop();
      calls.push({name,method,body:req.postDataJSON?.()||{}});
      if (name === "layan_is_admin") return reply(route, true);
      if (name === "layan_admin_list_service_matching_requests") return reply(route, [requestRow]);
      if (name === "layan_admin_list_service_matching_offers") return reply(route, [offerRow]);
      return reply(route, []);
    }
    if (path === "/rest/v1/directory_entities" && method === "GET") {
      calls.push({name:"directory_entities",method,url:req.url()});
      return reply(route, [directoryEntity]);
    }
    if (method === "GET") return reply(route, []);
    return route.fulfill({status:204,body:""});
  });

  await page.goto("/admin.html");
  await page.locator("#adminEmail").fill(user.email);
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminOtpCode")).toBeVisible();
  await page.locator("#adminOtpCode").fill("123456");
  await page.locator("#adminLoginSubmit").click();

  await expect(page.locator("#adminConsole")).toBeVisible();
  await page.locator('[data-view="service-matching"]').click();
  await expect(page.locator("#adminServiceMatching [data-asm-row]")).toHaveCount(1);
  await expect(page.locator("#adminServiceMatching [data-asm-row]")).toContainText("تشطيب شقة");
  await page.locator("#adminServiceMatching [data-asm-open]").click();

  const providerSelect = page.locator('#adminServiceMatching [name="provider_entity_id"]');
  await expect(providerSelect).toBeVisible();
  await expect(providerSelect).toContainText("Golden Ratio");
  await expect(page.locator("#adminServiceMatching [data-asm-offers]")).toContainText("عرض تشطيب متكامل");

  const summaryLink = page.locator("#adminServiceMatching [data-asm-offers] a[href^='https://wa.me/']");
  await expect(summaryLink).toBeVisible();
  const href = await summaryLink.getAttribute("href");
  const customerMessage = new URL(href).searchParams.get("text") || "";
  expect(customerMessage).toContain("420000");
  expect(customerMessage).toContain("Golden Ratio");
  expect(customerMessage).not.toContain("PRIVATE-PROVIDER-CONTACT");
  expect(customerMessage).not.toContain("شرط إحالة داخلي");
  expect(customerMessage).not.toContain("referral_terms");

  await providerSelect.selectOption(ENTITY_ID);
  await expect(page.locator('#adminServiceMatching [name="provider"]')).toHaveValue("Golden Ratio");
  await expect(page.locator('#adminServiceMatching [name="provider"]')).toHaveAttribute("readonly", "");
  await expect(page.locator('#adminServiceMatching [name="provider_category"]')).toHaveValue("هندسة وتصميم");
  await expect(page.locator('#adminServiceMatching [name="provider_category"]')).toHaveAttribute("readonly", "");

  expect(calls.some(c => c.name === "layan_admin_list_service_matching_requests")).toBe(true);
  expect(calls.some(c => c.name === "layan_admin_list_service_matching_offers")).toBe(true);
  expect(calls.some(c => c.name === "directory_entities" && c.url.includes("/rest/v1/directory_entities?select=id,name_ar,entity_type,service_category"))).toBe(true);
});
