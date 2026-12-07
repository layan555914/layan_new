import { test, expect } from "@playwright/test";

const SUPABASE = "https://wisnmlbefdrkcbbqvdlg.supabase.co";
const categories = [
  "مواد البناء والتشطيب",
  "الأثاث والفرش وتجهيز الوحدات",
  "الصيانة وإدارة العقارات",
  "الاستشارات والخدمات العقارية",
  "مكاتب التصميم الهندسي",
  "مهندسو الديكور والتصميم الداخلي",
  "السيراميك والبورسلين والأدوات الصحية",
  "الإضاءة ووحدات الإنارة",
  "الستائر والمفروشات"
];

test("visitor submits a service ad to the private review queue without writing to public listings", async ({ page }) => {
  const state = { submissions: [], publicListingWrites: [] };
  await page.route(SUPABASE + "/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname;

    const reply = (body, status = 200) => route.fulfill({
      status, contentType: "application/json", body: JSON.stringify(body)
    });
    if (path === "/rest/v1/marketplace_categories" && method === "GET") {
      return reply(categories.map((name, index) => ({ name, description: "قسم اختباري", display_order: index + 1 })));
    }
    if (path === "/rest/v1/marketplace_listings") {
      if (method === "POST") {
        state.publicListingWrites.push(request.postDataJSON());
        return reply({ message: "Guest submissions must not insert here." }, 403);
      }
      return reply([]);
    }
    if (path.startsWith("/functions/v1/guest-intake") && method === "POST") {
      const payload = request.postDataJSON();
      state.submissions.push(payload);
      if (payload.action === "submit-service") return reply({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", status: "pending" }, 201);
      return reply({ error: "Unexpected guest action." }, 400);
    }
    if (path.startsWith("/rest/v1/")) return reply([]);
    if (path.startsWith("/auth/v1/")) return reply({});
    return reply({});
  });

  await page.goto("/marketplace.html");
  await page.locator("#openListingForm").click();
  const form = page.locator("#marketplaceListingForm");
  await expect(page.locator("#marketplaceListingDialog")).toBeVisible();
  await expect(page.locator("#authDialog")).not.toBeVisible();

  await form.locator("[name='category']").selectOption({ label: categories[0] });
  await form.locator("[name='listing_type']").selectOption({ label: "خدمة" });
  await form.locator("[name='title']").fill("خدمات تشطيب متكاملة");
  await form.locator("[name='description']").fill("نقدم خدمات التشطيب والصيانة للمنازل والوحدات داخل محافظة أسيوط.");
  await form.locator("[name='contact_name']").fill("مقدم خدمة تجريبي");
  await form.locator("[name='contact_phone']").fill("01012345678");
  expect(await form.locator("[name='contact_public_consent']").evaluate(el => el.required)).toBe(false);
  await expect(form.locator("[name='contact_public_consent']")).not.toBeChecked();

  await form.locator("button[type='submit']").click();

  await expect(form.locator("#marketplaceFormStatus")).toContainText("لن تظهر للزوار إلا بعد مراجعة الإدارة واعتماد النشر");
  expect(state.submissions).toHaveLength(1);
  expect(state.submissions[0].action).toBe("submit-service");
  expect(state.submissions[0].payload.contact_name).toBe("مقدم خدمة تجريبي");
  expect(state.submissions[0].payload.contact_public_consent).toBe(false);
  expect(state.submissions[0].payload.category).toBe(categories[0]);
  expect(state.submissions[0].image_paths).toEqual([]);
  expect(Object.hasOwn(state.submissions[0].payload, "owner_id")).toBe(false);
  expect(state.publicListingWrites).toHaveLength(0);
});
