import { test, expect } from "@playwright/test";

// Official sponsors and sponsored ads come from the database and are managed from the admin page.
const SUPABASE = "https://wisnmlbefdrkcbbqvdlg.supabase.co";
const USER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

async function mock(page) {
  const state = { authRequests: [], sponsors: [
    { id: "s1", name: "Rahma Builders", tier: "official", kicker: "الراعي الرسمي لمنصة أسيوط عقار", tagline: "مقاولات وتشطيبات فاخرة", subline: "Since 2001", logo_url: "./assets/brand/golden-ratio-logo.svg?v=1", link_url: "https://example.com/rahma", link_label: "زيارة الموقع", sort_order: 0, is_active: true },
    { id: "s2", name: "Nile Tiles", tier: "partner", tagline: "سيراميك وبورسلين", logo_url: "./assets/brand/golden-ratio-logo.svg?v=1", link_url: null, sort_order: 1, is_active: true }
  ], ads: [
    { id: "a1", owner_id: USER_ID, business_name: "layan", category: "سيراميك وبورسلين", title: "معرض سيراميك asuit", description: "أحدث موديلات السيراميك والبورسلين بأسعار المصنع.", image_url: null, target_url: null, contact_phone: "01012345678", placement_keys: ["home", "offers", "marketplace", "featured"], placement_order: {}, status: "active", price: 0, created_at: "2026-11-09T10:00:00Z" }
  ], links: [], companies: [
    { id: "a7e7c1b4-4b8f-4d23-8a11-21d90de65a01", source_type: "company_profile", company_name: "Golden Ratio", category: "مواد بناء", description: "حلول هندسية متكاملة ومواد بناء وتشطيب.", contact_phone: "01055556666", website_url: "https://goldenratio.example", image_url: "https://example.com/golden-ratio.jpg" },
    { id: "b8f8d2c5-5c9f-4e34-9b22-32e01ef76b12", source_type: "directory_entity", company_name: "ملف دليل اختبار", category: "مقاولات", description: "ملف منشور في دليل الشركات.", contact_phone: "01077778888", website_url: "https://directory.example", image_url: "https://example.com/directory.jpg" }
  ], rpc: [], patches: [], adPatches: [], posts: [] };
  const user = { id: USER_ID, email: "sponsor-admin@example.invalid", email_confirmed_at: "2026-11-01T00:00:00Z", app_metadata: {}, user_metadata: {} };
  const reply = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route(SUPABASE + "/**", async route => {
    const req = route.request(); const url = new URL(req.url()); const path = url.pathname; const method = req.method();
    if (path === "/auth/v1/otp") {
      state.authRequests.push({ path, body: req.postDataJSON?.() || {} });
      return reply(route, {});
    }
    if (path === "/auth/v1/verify") {
      state.authRequests.push({ path, body: req.postDataJSON?.() || {} });
      return reply(route, { access_token: "t", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user });
    }
    if (path === "/auth/v1/user") return reply(route, user);
    if (path.startsWith("/auth/v1/")) return reply(route, {});
    if (path.startsWith("/rest/v1/rpc/")) {
      const name = path.split("/").pop(); const body = req.postDataJSON?.() || {}; state.rpc.push({ name, body });
      if (name === "layan_is_admin") return reply(route, true);
      if (name === "layan_admin_companies_for_sponsored_ads") return reply(route, state.companies);
      if (name === "layan_admin_set_supplier_ad_company_link") {
        const row = {
          supplier_ad_id: body.p_supplier_ad_id,
          company_profile_id: body.p_company_profile_id || null,
          directory_entity_id: body.p_directory_entity_id || null
        };
        const existing = state.links.find(link => link.supplier_ad_id === row.supplier_ad_id);
        if (existing) Object.assign(existing, row); else state.links.push(row);
        return reply(route, "done");
      }
      if (name === "layan_admin_delete_sponsor") { state.sponsors = state.sponsors.filter(s => s.id !== body.p_id); return reply(route, "done"); }
      if (name === "layan_activate_supplier_ad") { const ad = state.ads.find(a => a.id === body.p_ad_id); if (ad) ad.status = "active"; return reply(route, { success: true }); }
      if (name === "layan_reorder_supplier_ads") { body.p_ordered_ad_ids.forEach((id, index) => { const ad = state.ads.find(a => a.id === id); if (ad) ad.placement_order = { ...(ad.placement_order || {}), [body.p_placement_key]: index }; }); return reply(route, { success: true, updated_ads: body.p_ordered_ad_ids.length }); }
      return reply(route, null);
    }
    if (path === "/rest/v1/platform_sponsors") {
      if (method === "POST") { const row = { id: "s" + (state.sponsors.length + 10), ...req.postDataJSON() }; state.posts.push(row); state.sponsors.push(row); return route.fulfill({ status: 201, body: "" }); }
      if (method === "PATCH") { const id = url.searchParams.get("id").replace("eq.", ""); const body = req.postDataJSON(); state.patches.push({ id, ...body }); Object.assign(state.sponsors.find(s => s.id === id) || {}, body); return route.fulfill({ status: 204, body: "" }); }
      return reply(route, state.sponsors);
    }
    if (path === "/rest/v1/property_offers") return reply(route, [
      {
        id: 101, title: "شقة سكنية للبيع في أسيوط", listing_purpose: "بيع", property_type: "شقة",
        city: "أسيوط", area: "حي شرق", area_m2: 120, total_price: 1500000,
        price_on_request: false, description: "وحدة سكنية منشورة للبيع في حي شرق.",
        image_urls: [], contact_phone: "01012345678", is_featured: false,
        created_at: "2026-11-20T10:00:00Z", updated_at: "2026-11-20T10:00:00Z"
      },
      {
        id: 102, title: "شقة قريبة من الخدمات بحي غرب", listing_purpose: "بيع", property_type: "شقة",
        city: "أسيوط", area: "حي غرب", area_m2: 135, total_price: 1650000,
        price_on_request: false, description: "وحدة سكنية بمساحة مناسبة في حي غرب.",
        image_urls: [], contact_phone: "01012345678", is_featured: false,
        created_at: "2026-11-19T10:00:00Z", updated_at: "2026-11-19T10:00:00Z"
      },
      {
        id: 103, title: "منزل مستقل بحي شرق", listing_purpose: "بيع", property_type: "بيت",
        city: "أسيوط", area: "حي شرق", area_m2: 160, total_price: 1900000,
        price_on_request: false, description: "منزل مستقل متاح للبيع في حي شرق.",
        image_urls: [], contact_phone: "01012345678", is_featured: false,
        created_at: "2026-11-18T10:00:00Z", updated_at: "2026-11-18T10:00:00Z"
      }
    ]);
    if (path === "/rest/v1/public_active_supplier_ads") return reply(route, state.ads.filter(a => a.status === "active"));
    if (path === "/rest/v1/supplier_ad_company_links") return reply(route, state.links);
    if (path === "/rest/v1/supplier_ads") {
      if (method === "POST") { const row = { id: "a" + (state.ads.length + 10), created_at: new Date().toISOString(), ...req.postDataJSON() }; state.ads.push(row); return reply(route, [{ id: row.id }], 201); }
      if (method === "PATCH") { const id = url.searchParams.get("id").replace("eq.", ""); const body = req.postDataJSON(); state.adPatches.push({ id, ...body }); Object.assign(state.ads.find(a => a.id === id) || {}, body); return route.fulfill({ status: 204, body: "" }); }
      return reply(route, state.ads);
    }
    if (method === "GET") return reply(route, []);
    return route.fulfill({ status: 204, body: "" });
  });
  return state;
}

test("home page shows the sponsors and the premium sponsored ad from the database", async ({ page }) => {
  await mock(page);
  await page.goto("/");
  const section = page.locator("#official-sponsor");
  await expect(section.locator(".os-premium h2")).toHaveText("Rahma Builders");
  await expect(section).toContainText("مقاولات وتشطيبات فاخرة");
  await expect(section.locator(".os-partner")).toContainText("Nile Tiles");
  const ad = page.locator(".sp-ad").first();
  await expect(ad).toContainText("معرض سيراميك asuit");
  // The shared premium ad component labels this placement as featured, not a paid "sponsored" disclosure.
  await expect(ad.locator(".sp-ad-badge")).toHaveText("★ مميز");
  await expect(ad.locator(".sp-ad-badge")).toHaveCSS("top", "6px");
  await expect(ad.locator(".sp-ad-monogram")).toBeVisible();
  await expect(ad.locator("a[href^='tel:']")).toBeVisible();
});

test("offers page inserts only ads explicitly assigned to the offers placement", async ({ page }) => {
  const state = await mock(page);
  state.ads[0].placement_keys = ["offers"];
  state.ads.push({
    id: "home-only-offer",
    owner_id: USER_ID,
    business_name: "إعلان الرئيسية فقط",
    category: "مواد البناء والتشطيب",
    title: "هذا الإعلان ليس مخصصًا لصفحة العقارات",
    description: "يجب ألا يظهر داخل قائمة العقارات.",
    image_url: null,
    target_url: null,
    contact_phone: "01022223333",
    placement_keys: ["home"],
    placement_order: {},
    status: "active",
    price: 0,
    created_at: "2026-11-10T10:00:00Z"
  });

  await page.goto("/offers.html");
  await expect(page.locator("#offersGrid .listing-card")).toHaveCount(3);
  const inlineAds = page.locator("#offersGrid [data-sponsor-inline]");
  await expect(inlineAds).toHaveCount(1);
  await expect(inlineAds.first()).toContainText("معرض سيراميك asuit");
  await expect(inlineAds.first()).not.toContainText("إعلان الرئيسية فقط");
  await expect(inlineAds.first().locator(".sp-ad-badge")).toHaveText("★ مميز");
});

test("admin adds, hides and deletes sponsors and publishes a sponsored ad", async ({ page }) => {
  const state = await mock(page);
  page.on("dialog", d => d.accept(d.type() === "prompt" ? "30" : undefined));
  await page.goto("/admin.html");
  await expect(page.locator("#adminConsole")).toBeHidden();
  await expect(page.locator("#adminPassword")).toHaveCount(0);
  await page.locator("#adminEmail").fill("sponsor-admin@example.invalid");
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminOtpCode")).toBeVisible();
  await page.locator("#adminOtpCode").fill("123456");
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminConsole")).toBeVisible();
  expect(state.authRequests).toEqual([
    { path: "/auth/v1/otp", body: { email: "sponsor-admin@example.invalid", create_user: false } },
    { path: "/auth/v1/verify", body: { email: "sponsor-admin@example.invalid", token: "123456", type: "email" } }
  ]);
  await page.locator("[data-view='sponsors']").click();
  await expect(page.locator("#adminSponsorsList")).toContainText("Rahma Builders");
  await expect(page.locator("#adminSponsoredAdsList")).toContainText("معرض سيراميك asuit");

  await page.locator("#addSponsorBtn").click();
  const dlg = page.locator(".as-dialog[open]");
  await dlg.locator("[name='name']").fill("Delta Paints");
  await dlg.locator("[name='tier']").selectOption("partner");
  await dlg.locator("[name='logo_url']").fill("https://example.com/logo.jpg");
  await dlg.locator("button[type='submit']").click();
  await expect.poll(() => state.posts.length).toBe(1);
  expect(state.posts[0]).toMatchObject({ name: "Delta Paints", tier: "partner", logo_url: "https://example.com/logo.jpg", is_active: true });

  await page.locator("[data-sponsor-id='s1'] [data-sp='toggle']").click();
  await expect.poll(() => state.patches.find(p => p.id === "s1")?.is_active).toBe(false);
  await page.locator("[data-sponsor-id='s2'] [data-sp='delete']").click();
  await expect.poll(() => state.rpc.some(r => r.name === "layan_admin_delete_sponsor" && r.body.p_id === "s2")).toBe(true);

  await page.locator("#addSponsoredAdBtn").click();
  const ad = page.locator(".as-dialog[open]");
  const availableAdCategories = await ad.locator("[name='category'] option").allTextContents();
  expect(availableAdCategories).toEqual(expect.arrayContaining([
    "الإضاءة ووحدات الإنارة",
    "السيراميك والبورسلين والأدوات الصحية",
    "مكاتب التصميم الهندسي"
  ]));
  await ad.locator("[name='company_record']").selectOption("company_profile:a7e7c1b4-4b8f-4d23-8a11-21d90de65a01");
  await expect(ad.locator("[name='business_name']")).toHaveValue("Golden Ratio");
  await expect(ad.locator("[name='category']")).toHaveValue("مواد بناء");
  await expect(ad.locator("[name='description']")).toHaveValue("حلول هندسية متكاملة ومواد بناء وتشطيب.");
  await expect(ad.locator("[name='contact_phone']")).toHaveValue("01055556666");
  await expect(ad.locator("[name='target_url']")).toHaveValue(/company.html\?id=/);
  await expect(ad.locator("[name='image_url']")).toHaveValue("https://example.com/golden-ratio.jpg");
  await ad.locator("[name='placement_keys'][value='marketplace']").check();
  await ad.locator("[name='placement_keys'][value='featured']").check();
  await ad.locator("[name='title']").fill("حلول هندسية ومواد بناء مع جولدن ريشيو");
  await ad.locator("[name='description']").fill("تواصل مع جولدن ريشيو للتعرف على الحلول الهندسية ومواد البناء.");
  await ad.locator("[name='days']").fill("15");
  await ad.locator("button[type='submit']").click();
  await expect.poll(() => state.rpc.find(r => r.name === "layan_activate_supplier_ad")?.body.p_days).toBe(15);
  const createdAd = state.ads.at(-1);
  expect(createdAd).toMatchObject({ business_name: "Golden Ratio", status: "active", owner_id: USER_ID, placement_keys: ["marketplace", "featured"] });
  expect(state.links).toContainEqual({
    supplier_ad_id: createdAd.id,
    company_profile_id: "a7e7c1b4-4b8f-4d23-8a11-21d90de65a01",
    directory_entity_id: null
  });
  expect(state.rpc.find(r => r.name === "layan_admin_set_supplier_ad_company_link")?.body)
    .toMatchObject({ p_supplier_ad_id: createdAd.id, p_company_profile_id: "a7e7c1b4-4b8f-4d23-8a11-21d90de65a01", p_directory_entity_id: null });
});


test("featured commercial ads only include ads assigned to the featured page", async ({ page }) => {
  const state = await mock(page);
  state.ads[0].placement_keys = ["home", "marketplace"];
  state.ads.push({
    id: "featured-only",
    owner_id: USER_ID,
    business_name: "شركة الظهور المميز",
    category: "مواد البناء والتشطيب",
    title: "إعلان مخصص لصفحة الإعلانات المميزة",
    description: "إعلان اختبار لموضع الصفحة المميزة.",
    image_url: null,
    target_url: null,
    contact_phone: "01022223333",
    placement_keys: ["featured"],
    status: "active",
    price: 0,
    created_at: "2026-11-10T10:00:00Z"
  });

  await page.goto("/featured.html");
  const grid = page.locator("#featuredSponsorsGrid");
  await expect(grid).toContainText("إعلان مخصص لصفحة الإعلانات المميزة");
  await expect(grid.locator(".sp-ad-badge")).toHaveText("★ مميز");
  await expect(grid).not.toContainText("معرض سيراميك asuit");
});


test("property detail page shows only ads explicitly assigned to the property-details placement", async ({ page }) => {
  const state = await mock(page);
  state.ads.push({
    id: "property-details-only",
    owner_id: USER_ID,
    business_name: "مركز تشطيب أسيوط",
    category: "مواد البناء والتشطيب",
    title: "عرض تشطيب للوحدات الجديدة",
    description: "خدمات تشطيب ومواد بناء لأصحاب الوحدات.",
    image_url: null,
    target_url: null,
    contact_phone: "01033334444",
    placement_keys: ["property_details"],
    status: "active",
    price: 0,
    created_at: "2026-11-20T11:00:00Z"
  });

  await page.goto("/property.html?id=101");
  const section = page.locator("#propertySponsoredAds");
  await expect(section).toBeVisible();
  await expect(section).toContainText("عرض تشطيب للوحدات الجديدة");
  await expect(section).toContainText("مركز تشطيب أسيوط");
  await expect(section).not.toContainText("معرض سيراميك asuit");
});


test("admin reorders active sponsored ads independently for each placement", async ({ page }) => {
  const state = await mock(page);
  state.ads.push({
    id: "a2", owner_id: USER_ID, business_name: "معرض أحدث",
    category: "أثاث", title: "إعلان أحدث", description: "إعلان اختبار للترتيب المستقل.",
    image_url: null, target_url: null, contact_phone: "01022223333",
    placement_keys: ["home", "marketplace"], placement_order: {},
    status: "active", price: 0, created_at: "2026-11-10T10:00:00Z"
  });

  await page.goto("/admin.html");
  await page.locator("#adminEmail").fill("sponsor-admin@example.invalid");
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminOtpCode")).toBeVisible();
  await page.locator("#adminOtpCode").fill("123456");
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminConsole")).toBeVisible();
  await page.locator("[data-view='sponsors']").click();

  const orderList = page.locator("#adminSponsoredAdsOrderList");
  await expect(orderList.locator("[data-order-ad-id]")).toHaveCount(2);
  await expect(orderList.locator("[data-order-ad-id]").first()).toHaveAttribute("data-order-ad-id", "a2");

  await orderList.locator("[data-order-ad-id='a1'] [data-ad-order='up']").click();
  await expect.poll(() => state.rpc.find(rpc => rpc.name === "layan_reorder_supplier_ads")?.body.p_ordered_ad_ids)
    .toEqual(["a1", "a2"]);
  await expect(orderList.locator("[data-order-ad-id]").first()).toHaveAttribute("data-order-ad-id", "a1");

  await page.locator("#adminSponsoredPlacementOrderFilter").selectOption("home");
  await expect(orderList.locator("[data-order-ad-id]").first()).toHaveAttribute("data-order-ad-id", "a2");
  expect(state.ads.find(ad => ad.id === "a1").placement_order).toMatchObject({ marketplace: 0 });
  expect(state.ads.find(ad => ad.id === "a2").placement_order).toMatchObject({ marketplace: 1 });
  expect(state.ads.find(ad => ad.id === "a1").placement_order).not.toHaveProperty("home");
});


test("editing a sponsored ad preserves an existing link when its company is no longer eligible", async ({ page }) => {
  const state = await mock(page);
  const inactiveCompanyId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  state.links.push({
    supplier_ad_id: "a1",
    company_profile_id: inactiveCompanyId,
    directory_entity_id: null
  });

  await page.goto("/admin.html");
  await page.locator("#adminEmail").fill("sponsor-admin@example.invalid");
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminOtpCode")).toBeVisible();
  await page.locator("#adminOtpCode").fill("123456");
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminConsole")).toBeVisible();
  await page.locator("[data-view='sponsors']").click();

  await page.locator("#adminSponsoredAdsList [data-ad='edit']").first().click();
  const dialog = page.locator(".as-dialog[open]");
  const companySelect = dialog.locator("[name='company_record']");
  await expect(companySelect).toHaveValue("company_profile:" + inactiveCompanyId);
  await expect(companySelect.locator("option:checked")).toContainText("غير متاح");

  await dialog.locator("button[type='submit']").click();
  await expect.poll(() => state.adPatches.length).toBe(1);
  expect(state.rpc.some(call => call.name === "layan_admin_set_supplier_ad_company_link")).toBe(false);
  expect(state.links).toContainEqual({
    supplier_ad_id: "a1",
    company_profile_id: inactiveCompanyId,
    directory_entity_id: null
  });
});
