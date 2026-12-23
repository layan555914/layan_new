import { test, expect } from "@playwright/test";
import zlib from "node:zlib";

// Every kind of listing a visitor can send must arrive in the admin review queue as "pending":
// all property types and purposes (shops, offices, land, rent, sale, assignment) and services.
const SUPABASE = "https://wisnmlbefdrkcbbqvdlg.supabase.co";
const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

// A real 2x2 PNG (what an iPhone screenshot gives) — must be converted to JPEG, not rejected.
function tinyPng() {
  const crc = buf => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.from([0, 200, 80, 40, 200, 80, 40, 0, 40, 80, 200, 40, 80, 200]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

async function mockBackend(page, { availableOffers = [] } = {}) {
  const state = { offers: [], services: [], uploads: [], expireNextUpload: false, refreshes: 0 };
  const user = { id: USER_ID, email: "all-types@example.invalid", email_confirmed_at: "2026-11-01T00:00:00Z", app_metadata: {}, user_metadata: {} };
  const reply = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route(SUPABASE + "/**", async route => {
    const req = route.request(); const url = new URL(req.url()); const path = url.pathname; const method = req.method();
    if (path === "/auth/v1/otp" && method === "POST") return reply(route, { message_id: "e2e-otp-message" });
    if (path === "/auth/v1/verify" && method === "POST") return reply(route, {
      access_token: "e2e-access-token", refresh_token: "e2e-refresh-token",
      token_type: "bearer", expires_in: 3600, user
    });
    if (path === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") state.refreshes++;
    if (path === "/auth/v1/token") return reply(route, { access_token: "t", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user });
    if (path === "/auth/v1/user") return reply(route, user);
    if (path.startsWith("/auth/v1/")) return reply(route, {});
    if (path.startsWith("/storage/v1/object/")) {
      if (state.expireNextUpload) { state.expireNextUpload = false; return reply(route, { statusCode: "403", error: "Unauthorized", message: '"exp" claim timestamp check failed', code: "AccessDenied" }, 400); }
      const body = req.postDataBuffer();
      state.uploads.push({ type: req.headers()["content-type"], jpeg: !!body && body[0] === 0xFF && body[1] === 0xD8 && body[2] === 0xFF });
      return reply(route, { Key: path });
    }
    if (path.startsWith("/rest/v1/rpc/")) return reply(route, path.endsWith("layan_is_admin") ? true : null);
    if (path === "/rest/v1/property_offers") {
      if (method === "POST") { const p = req.postDataJSON(); const row = { ...p, id: 300 + state.offers.length, created_at: new Date().toISOString() }; state.offers.push(row); return reply(route, [row], 201); }
      const s = url.searchParams.get("status") || "";
      return reply(route, s === "eq.pending" ? state.offers.filter(o => o.status === "pending") : s === "eq.available" ? availableOffers : []);
    }
    if (path === "/rest/v1/marketplace_listings") {
      if (method === "POST") { const p = req.postDataJSON(); state.services.push({ ...p, id: "svc-" + state.services.length, created_at: new Date().toISOString() }); return reply(route, [], 201); }
      const s = url.searchParams.get("status") || "";
      return reply(route, s === "eq.pending" ? state.services : []);
    }
    if (method === "GET") return reply(route, []);
    return route.fulfill({ status: 204, body: "" });
  });
  return state;
}

async function login(page) {
  // This helper authenticates without requesting a listing; the dedicated journey test
  // covers the separate behavior where OTP completion resumes an add-listing request.
  await page.locator("#loginBtn").click();
  await page.locator("#authEmail").fill("all-types@example.invalid");
  await page.locator("#authSubmit").click();
  await expect(page.locator("#authOtpCode")).toBeVisible();
  await page.locator("#authOtpCode").fill("123456");
  await page.locator("#authVerifyOtpBtn").click();
  await expect(page.locator("#authDialog")).not.toBeVisible();
}

const KINDS = [
  ["شقة", "بيع"], ["شقة", "إيجار"], ["شقة", "تنازل"], ["شقة", "استبدال"], ["فيلا", "بيع"],
  ["محل", "إيجار"], ["محل", "بيع"], ["مكتب إداري", "إيجار"], ["عيادة طبية", "بيع"],
  ["مخزن", "إيجار"], ["معرض", "بيع"], ["منزل", "بيع"], ["منزل", "إيجار"],
  ["أرض مطروحة للبناء", "بيع"], ["أرض تنازل", "تنازل"]
];

test("property offers require city and area before saving", async ({ page }) => {
  const state = await mockBackend(page);
  await page.goto("/");
  await login(page);
  await page.locator("#addOfferTop").click();
  const form = page.locator("#offerForm");
  await form.locator("[name='account_type']").selectOption("individual");
  await form.locator("[name='listing_purpose']").selectOption("بيع");
  await form.locator("[name='property_type']").selectOption("شقة");
  await form.locator("[name='title']").fill("شقة اختبار بدون منطقة");
  await form.locator("[name='total_price']").fill("550000");
  await form.locator("[name='city']").fill("مدينة أسيوط");

  await expect(form.locator("[name='city']")).toHaveAttribute("required", "");
  await expect(form.locator("[name='area']")).toHaveAttribute("required", "");

  // Simulate a client bypassing the browser's required attribute; the submit handler
  // must still refuse to send a location-incomplete offer to the database.
  await form.locator("[name='area']").evaluate(input => input.removeAttribute("required"));
  await form.locator("button[type='submit']").click();
  await expect(page.locator("#statusMessage")).toContainText("حدد المدينة / المركز والمنطقة");
  expect(state.offers).toHaveLength(0);
});

test("every property type and purpose reaches the admin review queue as pending", async ({ page }) => {
  test.setTimeout(120000);
  const state = await mockBackend(page);
  await page.goto("/");
  await login(page);
  const png = tinyPng();
  for (const [type, purpose] of KINDS) {
    await page.locator("#addOfferTop").click();
    const form = page.locator("#offerForm");
    await expect(page.locator("#offerDialog")).toBeVisible();
    await form.locator("[name='account_type']").selectOption("individual");
    await form.locator("[name='listing_purpose']").selectOption(purpose);
    await form.locator("[name='property_type']").selectOption(type);
    await form.locator("[name='title']").fill(`${type} ${purpose} اختبار`);
    await form.locator("[name='city']").fill("مدينة أسيوط");
    await form.locator("[name='area']").fill("وسط البلد");
    await form.locator("[name='total_price']").fill(purpose === "إيجار" ? "6000" : purpose === "استبدال" ? "0" : "900000");
    if (purpose === "إيجار") {
      await expect(form.locator("#rentalFields")).toBeVisible();
      await expect(form.locator("#assignmentFields")).toBeHidden();
      await form.locator("[name='rental_period']").selectOption("سنوي");
      await form.locator("[name='rental_furnishing']").selectOption("مفروش");
      await form.locator("[name='rental_security_deposit']").fill("12000");
      await form.locator("[name='rental_minimum_months']").fill("12");
      await expect(form.locator("[data-price-label]")).toContainText("سنوي");
    } else {
      await expect(form.locator("#rentalFields")).toBeHidden();
    }
    if (purpose === "تنازل") await expect(form.locator("#assignmentFields")).toBeVisible();
    else await expect(form.locator("#assignmentFields")).toBeHidden();
    if (purpose === "بيع") await expect(form.locator("#saleFields")).toBeVisible();
    else await expect(form.locator("#saleFields")).toBeHidden();
    if (purpose === "استبدال") {
      await expect(form.locator("#exchangeFields")).toBeVisible();
      await expect(form.locator("#exchangeFields #transactionPriceFields")).toBeVisible();
      await expect(form.locator("[data-price-label]")).toHaveText("فرق السعر المطلوب (إن وجد)");
      await expect(form.locator("#exchangeDescriptionHint")).toBeVisible();
      await form.locator("[name='description']").fill("مطلوب استبدال العقار بعقار مناسب في أسيوط مع توضيح فرق السعر.");
    } else {
      await expect(form.locator("#exchangeFields")).toBeHidden();
    }
    await form.locator("[name='photos']").setInputFiles({ name: "IMG_0001.PNG", mimeType: "image/png", buffer: png });
    const before = state.offers.length;
    await page.evaluate(() => { document.getElementById("statusMessage").textContent = ""; });
    await form.locator("button[type='submit']").click();
    await expect.poll(() => state.offers.length, { message: `${type} / ${purpose} was not sent`, timeout: 15000 }).toBe(before + 1);
    await expect(page.locator("#statusMessage")).toContainText("للمراجعة", { timeout: 15000 });
  }
  expect(state.offers).toHaveLength(KINDS.length);
  KINDS.forEach(([type, purpose], i) => {
    expect(state.offers[i]).toMatchObject({ listing_purpose: purpose, status: "pending", owner_id: USER_ID });
    expect(type.startsWith(state.offers[i].property_type)).toBe(true);
    expect(state.offers[i].image_urls).toHaveLength(1);
    if (purpose === "إيجار") {
      expect(state.offers[i]).toMatchObject({
        rental_period: "سنوي",
        rental_furnishing: "مفروش",
        rental_security_deposit: 12000,
        rental_minimum_months: 12
      });
    } else {
      expect(state.offers[i].rental_period).toBeNull();
      expect(state.offers[i].rental_furnishing).toBeNull();
      expect(state.offers[i].rental_security_deposit).toBeNull();
      expect(state.offers[i].rental_minimum_months).toBeNull();
    }
  });
  // PNG photos were converted and uploaded as real JPEG files.
  expect(state.uploads.length).toBe(KINDS.length);
  expect(state.uploads.every(u => u.type === "image/jpeg" && u.jpeg)).toBe(true);

  await page.goto("/admin.html");
  for (const offer of state.offers) await expect(page.locator(`[data-property-offer-id='${offer.id}']`)).toContainText(offer.title);
});

test("a service listing reaches the admin review queue as pending", async ({ page }) => {
  const state = await mockBackend(page);
  await page.goto("/marketplace.html");
  await page.evaluate(() => {
    localStorage.setItem("layan-supabase-session", "x");
  });
  // Sign in through the main site, then open the service form.
  await page.goto("/");
  await login(page);
  await page.goto("/marketplace.html?add=1");
  const form = page.locator("#marketplaceListingForm");
  await expect(page.locator("#marketplaceListingDialog")).toBeVisible();
  await form.locator("[name='category']").selectOption("مواد البناء والتشطيب");
  await form.locator("[name='title']").fill("مكتب تشطيبات اختبار");
  await form.locator("[name='description']").fill("تشطيب كامل للشقق والمحلات");
  await form.locator("[name='city']").selectOption({ index: 1 }).catch(async () => form.locator("[name='city']").fill("مدينة أسيوط"));
  await form.locator("[name='contact_phone']").fill("01012345678");
  await form.locator("[name='images']").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: tinyPng() });
  await form.locator("button[type='submit']").click();
  await expect(page.locator("#marketplaceFormStatus")).toContainText("تم استلام إعلانك", { timeout: 15000 });
  expect(state.services).toHaveLength(1);
  expect(state.services[0]).toMatchObject({ category: "مواد البناء والتشطيب", status: "pending", owner_id: USER_ID });

  await page.goto("/admin.html");
  await expect(page.locator("[data-marketplace-id='svc-0']")).toContainText("مكتب تشطيبات اختبار");
});

test("rooms follow the property type, and a project ad can be sent without a price", async ({ page }) => {
  const state = await mockBackend(page);
  await page.goto("/");
  await login(page);
  await page.locator("#addOfferTop").click();
  const form = page.locator("#offerForm");
  const bedrooms = form.locator("[data-rooms-field='bedrooms']");
  const bathrooms = form.locator("[data-rooms-field='bathrooms']");
  await form.locator("[name='property_type']").selectOption("شقة");
  await expect(bedrooms).toBeVisible();
  await form.locator("[name='property_type']").selectOption("محل");
  await expect(bedrooms).toBeHidden();
  await expect(bathrooms).toBeVisible();
  await form.locator("[name='property_type']").selectOption("أرض مطروحة للبناء");
  await expect(bathrooms).toBeHidden();
  await form.locator("[name='property_type']").selectOption("مشروع عقاري");
  await expect(bedrooms).toBeHidden();
  await expect(form.locator("[name='total_price']")).not.toHaveAttribute("required", "");
  await expect(form.locator("[data-price-label]")).toContainText("اختياري");

  await form.locator("[name='account_type']").selectOption("individual");
  await form.locator("[name='listing_purpose']").selectOption("بيع");
  await form.locator("[name='title']").fill("مشروع سكني جديد بأسيوط الجديدة");
  await form.locator("[name='city']").fill("أسيوط الجديدة");
  await form.locator("[name='area']").fill("منطقة المشروع");
  await form.locator("[name='photos']").setInputFiles({ name: "project.png", mimeType: "image/png", buffer: tinyPng() });
  await form.locator("button[type='submit']").click();
  await expect.poll(() => state.offers.length, { timeout: 15000 }).toBe(1);
  expect(state.offers[0]).toMatchObject({ property_type: "مشروع عقاري", price_on_request: true });
  expect(state.offers[0].bedrooms || 0).toBe(0);
  expect(state.offers[0].bathrooms || 0).toBe(0);
});


test("image upload survives an expired login token (refreshes once and retries)", async ({ page }) => {
  const state = await mockBackend(page);
  await page.goto("/");
  await login(page);
  state.expireNextUpload = true;
  const result = await page.evaluate(async () => {
    const bytes = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 74, 70, 73, 70, 0, 1, 0xFF, 0xD9]);
    const file = new File([bytes], "photo.jpg", { type: "image/jpeg" });
    try { return { urls: await window.LAYAN_SUPABASE.uploadImages([file]) }; } catch (e) { return { error: e.message }; }
  });
  expect(result.error).toBeUndefined();
  expect(result.urls).toHaveLength(1);
  expect(state.refreshes).toBe(1);
  expect(state.uploads).toHaveLength(1);
});

test("homepage add-property buttons all open the listing form, including the mobile nav", async ({ page }) => {
  await mockBackend(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const dialog = page.locator("#offerDialog");
  const close = page.locator("#closeDialog");
  const fixedMobileButton = page.locator("#mobileAddOfferBtn");
  const dataButtons = page.locator("[data-open-add-offer]");

  await expect(page.locator("#addOfferTop")).toHaveText("أضف عقارك");
  await expect(page.locator("#addOfferBtn")).toHaveText("أضف عقارك");
  await expect(fixedMobileButton).toContainText("أضف عقارك");
  await expect(fixedMobileButton).toHaveAttribute("aria-label", "أضف عقارك");
  await expect(dataButtons).toHaveCount(3);
  await expect(fixedMobileButton).toBeVisible();

  const directButtons = [
    page.locator("#addOfferTop"),
    page.locator("#addOfferBtn"),
    fixedMobileButton
  ];

  for (const button of directButtons) {
    await expect(button).toBeVisible();
    await button.click();
    await expect(dialog).toBeVisible();
    await close.click();
    await expect(dialog).not.toBeVisible();
  }

  for (let i = 0; i < await dataButtons.count(); i++) {
    const button = dataButtons.nth(i);
    await expect(button).toHaveText("أضف عقارك");
    await button.evaluate(element => element.click());
    await expect(dialog).toBeVisible();
    await close.click();
    await expect(dialog).not.toBeVisible();
  }
});


test("synthetic test-property fixtures are hidden from public preview pages", async ({ page }) => {
  const fixtures = [
    {
      id: 1,
      title: "اختبار واجهة — شقة وهمية (لا تتصل)",
      property_type: "شقة",
      listing_purpose: "تنازل",
      city: "مدينة اختبار 01",
      area: "منطقة اختبار 01",
      total_price: 450000,
      down_payment: 150000,
      paid_amount: 150000,
      remaining_amount: 300000,
      monthly_installment: 6000,
      remaining_installments: 300000,
      status: "available",
      verification_status: "verified",
      developer_name: "مطور افتراضي للاختبار",
      project_name: "مشروع افتراضي للاختبار",
      image_urls: [],
      created_at: "2026-11-03T11:08:02.723Z"
    },
    {
      id: 2,
      title: "اختبار واجهة — محل تجاري وهمي (لا تتصل)",
      property_type: "محل",
      listing_purpose: "تنازل",
      city: "مدينة اختبار 01",
      area: "منطقة اختبار 01",
      total_price: 620000,
      down_payment: 200000,
      paid_amount: 200000,
      remaining_amount: 420000,
      monthly_installment: 8500,
      remaining_installments: 420000,
      status: "available",
      verification_status: "verified",
      developer_name: "مطور افتراضي للاختبار",
      project_name: "مشروع افتراضي للاختبار",
      image_urls: [],
      created_at: "2026-11-03T11:08:02.723Z"
    }
  ];
  await mockBackend(page, { availableOffers: fixtures });
  await page.goto("/");

  const grid = page.locator("#offersGrid");
  await expect(grid).not.toContainText("شقة وهمية");
  await expect(grid).not.toContainText("محل تجاري وهمي");
  await expect(grid.locator(".empty-state")).toContainText("لا توجد عروض منشورة حاليًا");
});

test("homepage hub presents six primary sections and four compact shortcuts", async ({ page }) => {
  await page.goto("/");
  const grid = page.locator("#sections .home-hub-grid");
  const cards = grid.locator(".home-hub-card");
  const shortcuts = page.locator("#sections .home-hub-quicklinks a");

  await expect(cards).toHaveCount(6);
  await expect(shortcuts).toHaveCount(4);
  await expect(cards.nth(0)).toContainText("العقارات");
  await expect(cards.nth(1)).toContainText("سوق الخدمات");
  await expect(cards.nth(2)).toContainText("الشركات");
  await expect(cards.nth(3)).toContainText("الدليل العقاري");
  await expect(cards.nth(4)).toContainText("دليل الأسعار");
  await expect(cards.nth(5)).toContainText("اطلب عقارك");

  const columns = await grid.evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length
  );
  expect(columns).toBe(3);
  await expect(shortcuts.nth(0)).toContainText("طلبات العملاء");
  await expect(shortcuts.nth(1)).toContainText("حاسبة التنازل");
  await expect(shortcuts.nth(2)).toContainText("إعلاناتي");
  await expect(shortcuts.nth(3)).toContainText("أعلن معنا");
});

