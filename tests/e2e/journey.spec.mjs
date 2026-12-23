import { test, expect } from "@playwright/test";

const SUPABASE = "https://wisnmlbefdrkcbbqvdlg.supabase.co";
const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EMAIL = "journey-test@example.invalid";
const FIRST_ID = "101";
const CREATED_ID = "202";

function makeOffer(overrides = {}) {
  return {
    id: FIRST_ID,
    owner_id: USER_ID,
    title: "شقة مميزة بأسيوط الجديدة",
    governorate: "أسيوط",
    city: "أسيوط الجديدة",
    area: "الهضبة",
    property_type: "شقة",
    listing_purpose: "تنازل",
    total_price: 900000,
    down_payment: 150000,
    paid_amount: 250000,
    remaining_amount: 650000,
    assignment_fee: 25000,
    monthly_installment: 8000,
    description: "عقار سكني بموقع مناسب داخل أسيوط الجديدة، مع تفاصيل واضحة للتواصل والاستفسار.",
    contact_name: "معلن اختبار",
    contact_phone: "01012345678",
    image_urls: [],
    status: "available",
    verification_status: "verified",
    developer_approval_status: "unknown",
    created_at: "2026-11-02T09:00:00.000Z",
    ...overrides
  };
}

async function installBackendMocks(page) {
  const offers = [makeOffer()];
  const state = { createdPayload: null, adminReviews: [], ownerVideoReviews: [], otpRequests: [] };
  const user = {
    id: USER_ID,
    email: EMAIL,
    created_at: "2026-11-02T08:00:00.000Z",
    last_sign_in_at: "2026-11-02T09:00:00.000Z",
    email_confirmed_at: "2026-11-02T08:00:00.000Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {}
  };

  const reply = (route, body, status = 200) => route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body)
  });
  const empty = route => route.fulfill({ status: 204, body: "" });

  await page.route(SUPABASE + "/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname;

    // Supabase Auth is simulated locally. No real account is accessed or changed.
    if (path === "/auth/v1/otp" && method === "POST") {
      state.otpRequests.push(request.postDataJSON());
      return reply(route, { message_id: "e2e-otp-message" });
    }
    if (path === "/auth/v1/verify" && method === "POST") {
      return reply(route, {
        access_token: "e2e-access-token",
        refresh_token: "e2e-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        user
      });
    }
    if (path === "/auth/v1/token" && method === "POST") {
      return reply(route, {
        access_token: "e2e-access-token",
        refresh_token: "e2e-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user
      });
    }
    if (path === "/auth/v1/user" && method === "GET") return reply(route, user);
    if (path === "/auth/v1/logout" && method === "POST") return empty(route);
    if (path.startsWith("/auth/v1/")) return reply(route, {});

    if (path.startsWith("/functions/v1/guest-intake") && method === "POST") {
      const body = request.postDataJSON();
      if (body.action === "admin-preview-owner-video") {
        return reply(route, { url: "https://example.invalid/test-owner-video.mp4" });
      }
      if (body.action === "admin-review-owner-video") {
        state.ownerVideoReviews.push(body);
        const offer = offers.find(item => String(item.id) === String(body.id));
        if (offer && body.decision === "approve") offer.status = "available";
        if (offer && body.decision === "reject") offer.status = "rejected";
        return reply(route, { status: offer?.status || "pending" });
      }
      return reply(route, {});
    }
    if (path.startsWith("/functions/v1/asyut-admin")) return reply(route, { users: [] });
    if (path.startsWith("/functions/v1/asyut-push")) return reply(route, { sent: 0 });

    if (path.startsWith("/rest/v1/rpc/")) {
      const rpc = path.split("/").pop();
      if (rpc === "layan_is_admin") return reply(route, true);
      if (rpc === "layan_company_owner_profile") return reply(route, {
        id: "c1111111-1111-4111-8111-111111111111",
        company_name: "شركة اختبار أسيوط",
        category: "شركات عقارية",
        status: "needs_changes",
        admin_notes: "يرجى استكمال بيانات العنوان",
        update_status: null,
        update_notes: null
      });
      if (rpc === "layan_admin_review_property_offer" && method === "POST") {
        const body = request.postDataJSON();
        const offer = offers.find(item => String(item.id) === String(body.p_id));
        state.adminReviews.push(body);
        if (offer && body.p_action === "approve") offer.status = "available";
        if (offer && body.p_action === "reject") {
          offer.status = "rejected";
          offer.verification_notes = body.p_notes || "";
        }
        return reply(route, null);
      }
      return reply(route, null);
    }

    if (path === "/rest/v1/property_offers") {
      if (method === "GET") {
        const idFilter = url.searchParams.get("id") || "";
        const statusFilter = url.searchParams.get("status") || "";
        const ownerFilter = url.searchParams.get("owner_id") || "";
        let rows = [...offers];

        if (idFilter.startsWith("eq.")) {
          rows = rows.filter(item => String(item.id) === idFilter.slice(3));
        } else if (idFilter.startsWith("in.(")) {
          const ids = idFilter.slice(4, -1).split(",").map(v => decodeURIComponent(v));
          rows = rows.filter(item => ids.includes(String(item.id)));
        }
        if (ownerFilter.startsWith("eq.")) rows = rows.filter(item => item.owner_id === ownerFilter.slice(3));
        if (statusFilter.startsWith("eq.")) rows = rows.filter(item => item.status === statusFilter.slice(3));
        return reply(route, rows);
      }
      if (method === "POST") {
        const payload = request.postDataJSON();
        state.createdPayload = payload;
        const created = makeOffer({
          ...payload,
          id: CREATED_ID,
          owner_id: USER_ID,
          status: "pending",
          verification_status: "pending",
          created_at: "2026-11-02T10:00:00.000Z"
        });
        offers.push(created);
        return reply(route, [created], 201);
      }
      return empty(route);
    }

    if (path === "/rest/v1/user_favorite_offers") {
      if (method === "GET") return reply(route, []);
      if (method === "POST") return reply(route, [{ user_id: USER_ID, offer_id: FIRST_ID }], 201);
      return empty(route);
    }
    if (path === "/rest/v1/buyer_preferences" && method === "GET") return reply(route, []);
    if (path === "/rest/v1/buyer_offer_alerts" && method === "GET") return reply(route, []);
    if (path === "/rest/v1/buyer_offer_alerts" && method === "POST") return reply(route, [], 201);

    // Other read-only page sections used by the dashboard are empty fixtures.
    if (method === "GET") return reply(route, []);
    return empty(route);
  });

  return { offers, state };
}

test("property submit feedback stays visible without overflow on desktop and mobile", async ({ page }) => {
  await installBackendMocks(page);
  await page.goto("/");
  await page.evaluate(() => {
    const dialog = document.getElementById("offerDialog");
    if (dialog && !dialog.open) dialog.showModal();
  });

  const dock = page.locator("#offerDialog .lf-submit-dock");
  const status = page.locator("#offerDialog #formStatusMessage");
  const submit = page.locator("#offerDialog button[type='submit']");
  await expect(dock).toBeVisible();
  await expect(submit).toBeVisible();

  await status.evaluate(element => {
    element.textContent = "جارٍ رفع فيديو العقار (13.6 ميجابايت) إلى مساحة خاصة. اترك النموذج مفتوحًا حتى يكتمل الرفع.";
    element.dataset.state = "busy";
    element.closest(".lf-submit-dock")?.classList.add("has-status");
  });
  await expect(status).toBeVisible();

  const layout = await page.evaluate(() => {
    const dialog = document.getElementById("offerDialog");
    const form = document.getElementById("offerForm");
    const dock = form?.querySelector(".lf-submit-dock");
    const status = form?.querySelector("#formStatusMessage");
    const submit = form?.querySelector("button[type='submit']");
    const rect = element => {
      const box = element.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
    };
    const columns = getComputedStyle(dock).gridTemplateColumns.split(" ").filter(Boolean);
    const statusRect = rect(status);
    const submitRect = rect(submit);
    return {
      viewportWidth: window.innerWidth,
      dockPosition: getComputedStyle(dock).position,
      columnCount: columns.length,
      formFits: form.scrollWidth <= form.clientWidth + 1,
      dialogFits: dialog.scrollWidth <= dialog.clientWidth + 1,
      controlsDoNotOverlap: statusRect.right <= submitRect.left + 1 ||
        submitRect.right <= statusRect.left + 1 ||
        statusRect.bottom <= submitRect.top + 1 ||
        submitRect.bottom <= statusRect.top + 1
    };
  });

  expect(layout.dockPosition).toBe("sticky");
  expect(layout.formFits).toBe(true);
  expect(layout.dialogFits).toBe(true);
  expect(layout.controlsDoNotOverlap).toBe(true);
  expect(layout.columnCount).toBe(layout.viewportWidth <= 640 ? 1 : 2);
});

test("visitor can open the individual property form without signing in", async ({ page }) => {
  await installBackendMocks(page);
  await page.goto("/");
  await page.locator("#addOfferTop").click();

  await expect(page.locator("#offerDialog")).toBeVisible();
  await expect(page.locator("#authDialog")).not.toBeVisible();
  const form = page.locator("#offerForm");
  expect(await form.locator("[name='contact_name']").evaluate(el => el.required)).toBe(true);
  expect(await form.locator("[name='contact_phone']").evaluate(el => el.required)).toBe(true);
  await expect(form.locator("#formStatusMessage")).toContainText("يمكنك إضافة إعلانك كزائر دون حساب");
});

test("first-visit install invitation appears on direct public entry pages", async ({ page }) => {
  for (const path of ["/", "/offers.html", "/marketplace.html", "/buyer-requests.html", "/property.html", "/ads/49.html", "/about.html", "/advertise.html", "/terms.html", "/privacy.html", "/guide.html", "/payment.html", "/companies.html", "/company.html", "/company-albenaa-arabi-star.html", "/directory.html", "/favorites.html", "/featured.html", "/know-more.html", "/my-listings.html", "/project.html", "/requests.html", "/service-requests-board.html", "/service-requests.html", "/404.html"]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    const banner = page.locator("#installAppBanner");
    await expect(banner).toBeVisible();
    await expect(banner.locator("#installAppBtn")).toBeVisible();
    const isBesideBrand = await banner.evaluate(element =>
      element.parentElement?.classList.contains("brand-install-group") &&
      (element.previousElementSibling?.classList.contains("brand") ||
        element.previousElementSibling?.classList.contains("info-brand"))
    );
    expect(isBesideBrand, `install action should sit beside the logo on ${path}`).toBe(true);
  }
});

test("customer can search, open, save, submit, track and admin-review a property offer", async ({ page }) => {
  const { offers, state } = await installBackendMocks(page);

  // 1. Public discovery and filtering.
  await page.goto("/");
  if ((page.viewportSize()?.width || 1365) <= 500) {
    const dimensions = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1);
  }
  await expect(page.locator("#offersGrid .offer-card").first()).toContainText("شقة مميزة بأسيوط الجديدة");

  await page.locator("#heroPurposeFilter").selectOption("تنازل");
  await page.locator("#heroTypeFilter").selectOption("شقة");
  await page.locator("#heroAreaFilter").selectOption("أسيوط الجديدة");
  await page.locator("#heroBudgetFilter").fill("1000000");
  await page.locator("#heroQuickSearch button[type='submit']").click();
  await expect(page.locator("#offersGrid .offer-card")).toHaveCount(1);
  await expect(page.locator("#offersGrid .offer-card").first()).toContainText("أسيوط الجديدة");

  // 2. The property details route must accept the database's bigint ID.
  await page.locator("#offersGrid .details-button").click();
  await expect(page).toHaveURL(/property\.html\?id=101/);
  await expect(page.locator("#propertyDetailsRoot")).toContainText("شقة مميزة بأسيوط الجديدة");
  await expect(page.locator("#propertyDetailsRoot a[href^='tel:']").first()).toBeVisible();

  // 3. Saving an offer is reflected on the dedicated favorites page.
  await page.goto("/");
  await page.locator("#offersGrid [data-favorite-id='101']").click();
  await expect(page.locator("#offersGrid [data-favorite-id='101']")).toHaveAttribute("aria-pressed", "true");
  await page.goto("/favorites.html");
  await expect(page.locator("#favoritesGrid")).toContainText("شقة مميزة بأسيوط الجديدة");
  await expect(page.locator("#favoritesCount")).toContainText("1");

  // 4. Account creation remains available from the explicit login action.
  // Adding an individual property is now a guest-capable flow and must not force authentication.
  await page.goto("/");
  await page.locator("#loginBtn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
  await page.locator("#authToggle").click();
  await page.locator("#authEmail").fill(EMAIL);
  await page.locator("#authSubmit").click();
  await expect(page.locator("#authOtpCode")).toBeVisible();
  expect(state.otpRequests).toEqual([{ email: EMAIL, create_user: true }]);
  await page.locator("#authOtpCode").fill("123456");
  await page.locator("#authVerifyOtpBtn").click();
  await expect(page.locator("#authStatus")).toContainText("تم إنشاء الحساب وتسجيل الدخول بنجاح");
  await expect(page.locator("#authDialog")).not.toBeVisible();

  // Signed-in customers can still open the same property form.
  await page.locator("#addOfferTop").click();
  await expect(page.locator("#offerDialog")).toBeVisible();

  const form = page.locator("#offerForm");
  await expect(page.locator("#offerDialog")).toBeVisible();
  await form.locator("[name='title']").fill("إعلان اختبار رحلة المستخدم");
  await form.locator("[name='property_type']").selectOption("برج");
  await expect(form.locator("#buildingDetailsFields")).toBeVisible();
  await expect(form.locator("[name='building_floors']")).toBeEnabled();
  await expect(form.locator("[name='bedrooms']")).toBeHidden();
  await expect(form.locator("[name='bathrooms']")).toBeHidden();

  // Each transaction gets its own visible price control and only its own details.
  await form.locator("[name='listing_purpose']").selectOption("بيع");
  await expect(form.locator("#saleFields")).toBeVisible();
  await expect(form.locator("#saleFields #transactionPriceFields")).toBeVisible();
  await expect(form.locator("#rentalFields")).toBeHidden();
  await expect(form.locator("#assignmentFields [name='down_payment']")).toBeDisabled();

  await form.locator("[name='listing_purpose']").selectOption("استبدال");
  await expect(form.locator("#exchangeFields")).toBeVisible();
  await expect(form.locator("#exchangeFields #transactionPriceFields")).toBeVisible();
  await expect(form.locator("[data-price-label]")).toHaveText("فرق السعر المطلوب (إن وجد)");
  await expect(form.locator("#exchangeDescriptionHint")).toBeVisible();
  await expect(form.locator("#saleFields")).toBeHidden();
  await expect(form.locator("#rentalFields")).toBeHidden();
  await expect(form.locator("#assignmentFields")).toBeHidden();

  await form.locator("[name='listing_purpose']").selectOption("إيجار");
  await expect(form.locator("#rentalFields")).toBeVisible();
  await expect(form.locator("#rentalFields #transactionPriceFields")).toBeVisible();
  await expect(form.locator("[name='rental_period']")).toBeEnabled();
  await expect(form.locator("#saleFields [name='discount_amount']")).toBeDisabled();
  await expect(form.locator("#assignmentFields [name='down_payment']")).toBeDisabled();

  await form.locator("[name='listing_purpose']").selectOption("تنازل");
  await expect(form.locator("#assignmentFields")).toBeVisible();
  await expect(form.locator("#assignmentFields #transactionPriceFields")).toBeVisible();
  await expect(form.locator("#saleFields")).toBeHidden();
  await expect(form.locator("#rentalFields")).toBeHidden();
  await expect(form.locator("#rentalFields [name='rental_period']")).toBeDisabled();

  await form.locator("[name='city']").fill("أسيوط الجديدة");
  await form.locator("[name='area']").fill("الهضبة");
  await form.locator("[name='total_price']").fill("1200000");
  await form.locator("[name='down_payment']").fill("200000");
  await form.locator("[name='paid_amount']").fill("400000");
  await form.locator("[name='remaining_amount']").fill("800000");
  await form.locator("[name='remaining_installments']").fill("80");
  await form.locator("[name='monthly_installment']").fill("10000");
  await form.locator("[name='assignment_fee']").fill("25000");
  await form.locator("[name='building_floors']").fill("12");
  await form.locator("[name='building_units_count']").fill("60");
  await form.locator("[name='building_available_units_count']").fill("61");
  await form.locator("[name='contact_phone']").fill("01012345678");
  await form.locator("[name='contact_consent']").check();
  await form.locator("[name='description']").fill("إعلان تجريبي للتأكد من استلام المنصة بيانات العقار وإرساله إلى قائمة مراجعة الإدارة.");
  await form.locator("[name='promotion_plan']").selectOption("standard");
  await form.locator("button[type='submit']").click();
  await expect(page.locator("#statusMessage")).toContainText("عدد الوحدات المتاحة لا يمكن أن يتجاوز إجمالي عدد الوحدات.");
  expect(state.createdPayload).toBeNull();

  await form.locator("[name='building_available_units_count']").fill("15");

  // Simulate a slower private MP4 upload and verify visible feedback while
  // duplicate submission and closing the form are temporarily disabled.
  await page.route(SUPABASE + "/functions/v1/guest-intake?action=owner-upload-video", async route => {
    await new Promise(resolve => setTimeout(resolve, 700));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ path: "owner-pending/" + USER_ID + "/videos/11111111-1111-4111-8111-111111111111.mp4" })
    });
  });
  await form.locator("[name='video_file']").setInputFiles({
    name: "submission-test.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from([0, 0, 0, 12, 102, 116, 121, 112, 0, 0, 0, 0])
  });
  const submitButton = form.locator("button[type='submit']");
  await submitButton.click();
  await expect(submitButton).toBeDisabled();
  await expect(submitButton).toContainText("جارٍ الإرسال...");
  await expect(page.locator("#closeDialog")).toBeDisabled();
  await expect(form.locator("#formStatusMessage")).toContainText("جارٍ رفع فيديو العقار");
  await expect(form.locator("#formStatusMessage")).toContainText("ميجابايت");
  await expect(submitButton).toBeEnabled();

  await expect(page.locator("#statusMessage")).toContainText("تم إرسال العرض للمراجعة");
  expect(state.createdPayload).toBeTruthy();
  expect(state.createdPayload.status).toBe("pending");
  expect(state.createdPayload.owner_id).toBe(USER_ID);
  expect(state.createdPayload.total_price).toBe(1200000);
  expect(state.createdPayload.video_staging_path).toContain("owner-pending/" + USER_ID + "/videos/");
  expect(state.createdPayload.paid_amount + state.createdPayload.remaining_amount).toBe(1200000);
  expect(state.createdPayload.remaining_amount).toBe(800000);
  expect(state.createdPayload.remaining_installments).toBe(80);
  expect(state.createdPayload.assignment_fee).toBe(25000);
  expect(state.createdPayload.property_type).toBe("برج");
  expect(state.createdPayload.building_floors).toBe(12);
  expect(state.createdPayload.building_units_count).toBe(60);
  expect(state.createdPayload.building_available_units_count).toBe(15);
  expect(state.createdPayload.rental_period).toBeNull();

  // 5. The advertiser sees the pending state in My Listings.
  await page.goto("/my-listings.html");
  await expect(page.locator("#myPropertyOffersGrid")).toContainText("إعلان اختبار رحلة المستخدم");
  await expect(page.locator("#myPropertyOffersGrid")).toContainText("قيد المراجعة");
  await expect(page.locator("#myPropertyOffersGrid")).toContainText("60 وحدة إجمالًا");
  await expect(page.locator("#myPropertyOffersGrid")).toContainText("15 وحدة متاحة");
  await expect(page.locator(".my-listings-company-note")).toContainText("إضافة وتحديث ملفات الشركات والأنشطة والمشروعات ورفع صورها تتم من خلال إدارة أسيوط عقار فقط.");
  await expect(page.locator(".my-listings-company-note a")).toContainText("تواصل مع الإدارة");
  await expect(page.locator("#myCompanyRequestsGrid")).toHaveCount(0);

  // 6. The admin panel checks the server-side allowlist and publishes the pending offer.
  await page.goto("/admin.html");
  // Step 2 of the admin workflow: «المراجعة والاعتماد».
  await page.locator("[data-view='review']").click();
  await expect(page.locator("#reviewPanel")).toBeVisible();
  const pendingCard = page.locator("[data-property-offer-id='202']");
  await expect(pendingCard).toContainText("إعلان اختبار رحلة المستخدم");
  await expect(pendingCard).toContainText("بيانات المبنى");
  await expect(pendingCard).toContainText("60 وحدة إجمالًا");
  page.once("dialog", dialog => dialog.accept());
  await pendingCard.locator("[data-property-action='approve']").click();
  await expect(page.locator("[data-property-offer-id='202']")).toHaveCount(0);
  expect(state.ownerVideoReviews).toHaveLength(1);
  expect(state.ownerVideoReviews[0]).toMatchObject({ action: "admin-review-owner-video", kind: "new", id: 202, decision: "approve" });
  expect(offers.find(item => String(item.id) === CREATED_ID).status).toBe("available");

  // 7. A newly published listing can now be opened from its public details URL.
  await page.goto("/property.html?id=202");
  const propertyDetails = page.locator("#propertyDetailsRoot");
  await expect(propertyDetails).toContainText("إعلان اختبار رحلة المستخدم");
  await expect(propertyDetails).toContainText("القيمة المعلنة للتنازل");
  await expect(propertyDetails).toContainText("عدد الأدوار");
  await expect(propertyDetails).toContainText("12");
  await expect(propertyDetails).toContainText("إجمالي الشقق والوحدات");
  await expect(propertyDetails).toContainText("60");
  await expect(propertyDetails).toContainText("الشقق والوحدات المتاحة للبيع أو الإيجار");
  await expect(propertyDetails).toContainText("15");
  await expect(propertyDetails).toContainText("المقدم عند التعاقد");
  await expect(propertyDetails).toContainText("إجمالي المدفوع (شامل المقدم)");
  await expect(propertyDetails).toContainText("المبلغ المتبقي");
  await expect(propertyDetails).toContainText("عدد الأقساط المتبقية");
  await expect(propertyDetails).toContainText("القسط الشهري");
  await expect(propertyDetails).toContainText("رسوم التنازل");
  const assignmentFigures = (await propertyDetails.locator(".property-facts-grid").innerText()).replace(/[^\d]/g, "");
  for (const amount of ["200000", "400000", "800000", "80", "10000", "25000"]) {
    expect(assignmentFigures).toContain(amount);
  }
});


test("a price-guide rental cadence link filters offers by the same period", async ({ page }) => {
  const { offers } = await installBackendMocks(page);
  offers.splice(0, offers.length,
    makeOffer({
      id: "301",
      title: "شقة للإيجار الشهري",
      listing_purpose: "إيجار",
      rental_period: "شهري",
      total_price: 6000
    }),
    makeOffer({
      id: "302",
      title: "شقة للإيجار السنوي",
      listing_purpose: "إيجار",
      rental_period: "سنوي",
      total_price: 60000
    })
  );

  await page.goto("/offers.html?purpose=%D8%A5%D9%8A%D8%AC%D8%A7%D8%B1&rental_period=%D8%B4%D9%87%D8%B1%D9%8A");
  await expect(page.locator("#offersGrid .offer-card")).toHaveCount(1);
  await expect(page.locator("#offersGrid .offer-card").first()).toContainText("شقة للإيجار الشهري");
  await expect(page.locator("#offersGrid")).not.toContainText("شقة للإيجار السنوي");

  await page.locator("#resetFiltersBtn").click();
  await expect(page.locator("#offersGrid .offer-card")).toHaveCount(2);
  expect(new URL(page.url()).searchParams.has("rental_period")).toBe(false);
});

test("property cards and detail pages open the Facebook sharer with the canonical listing URL", async ({ page }) => {
  const { offers } = await installBackendMocks(page);
  await page.addInitScript(() => {
    window.__asyutOpenedShareTargets = [];
    window.open = (url) => {
      window.__asyutOpenedShareTargets.push(String(url));
      return null;
    };
  });

  // The property card uses the static ad page, not a generic details query URL.
  await page.goto("/");
  const card = page.locator("#offersGrid .offer-card").first();
  await expect(card).toContainText("شقة مميزة بأسيوط الجديدة");
  const cardShare = card.locator(".asyut-item-share");
  await expect(cardShare).toBeVisible();
  await expect(cardShare).toContainText("مشاركة على فيسبوك");
  await cardShare.click();

  let opened = await page.evaluate(() => window.__asyutOpenedShareTargets.at(-1));
  let target = new URL(opened);
  expect(target.hostname).toBe("www.facebook.com");
  expect(target.pathname).toBe("/sharer/sharer.php");
  expect(target.searchParams.get("u")).toMatch(/\/ads\/101\.html$/);
  expect(target.searchParams.get("quote")).toContain("شقة مميزة بأسيوط الجديدة");

  // Details page exposes a Facebook button on both desktop and mobile, even with WhatsApp present.
  await page.goto("/property.html?id=101");
  const propertyRoot = page.locator("#propertyDetailsRoot");
  await expect(propertyRoot).toContainText("شقة مميزة بأسيوط الجديدة");
  if ((page.viewportSize()?.width || 1365) <= 500) {
    await expect(propertyRoot.getByRole("link", { name: "واتساب صاحب الإعلان", exact: true })).toBeVisible();
    const mobileBar = page.locator(".property-mobile-contact");
    await expect(mobileBar).toHaveClass(/has-three-actions/);
    const mobileColumns = await mobileBar.evaluate(element => getComputedStyle(element).gridTemplateColumns.split(" ").length);
    expect(mobileColumns).toBe(3);
    const mobileShare = page.locator("#mobileShareFallback");
    await expect(mobileShare).toBeVisible();
    await expect(mobileShare).toContainText("فيسبوك");
    await mobileShare.evaluate(button => button.click());
  } else {
    const desktopShare = page.locator("#sharePropertyBtn");
    await expect(desktopShare).toBeVisible();
    await desktopShare.click();
  }

  opened = await page.evaluate(() => window.__asyutOpenedShareTargets.at(-1));
  target = new URL(opened);
  expect(target.hostname).toBe("www.facebook.com");
  expect(target.searchParams.get("u")).toMatch(/\/ads\/101\.html$/);
  expect(target.searchParams.get("quote")).toContain("شقة مميزة بأسيوط الجديدة");

  // Generated listing pages must load the cache-busted sharing assets too.
  offers.push(makeOffer({
    id: "31",
    title: "كومبوند الربوة",
    listing_purpose: "بيع",
    property_type: "شقة",
    total_price: 1400000
  }));
  await page.goto("/ads/31.html");
  const staticPropertyRoot = page.locator("#propertyDetailsRoot");
  await expect(staticPropertyRoot).toContainText("كومبوند الربوة");

  const staticAssets = await page.evaluate(() => ({
    property: [...document.scripts].find(script => script.src.includes("/property.js"))?.src || "",
    share: [...document.scripts].find(script => script.src.includes("/share.js"))?.src || "",
    sponsoredCss: [...document.querySelectorAll('link[rel="stylesheet"]')]
      .find(link => link.href.includes("/assets/theme/property-sponsored.css"))?.href || ""
  }));
  expect(staticAssets.property).toContain("20261203-property-video-details-1");
  expect(staticAssets.share).toContain("20261202-facebook-property-share-1");
  expect(staticAssets.sponsoredCss).toContain("20261202-mobile-share-1");

  const staticShareButton = page.locator(
    (page.viewportSize()?.width || 1365) <= 500 ? "#mobileShareFallback" : "#sharePropertyBtn"
  );
  await expect(staticShareButton).toBeVisible();
  if ((page.viewportSize()?.width || 1365) <= 500) {
    await staticShareButton.evaluate(button => button.click());
  } else {
    await staticShareButton.click();
  }
  opened = await page.evaluate(() => window.__asyutOpenedShareTargets.at(-1));
  target = new URL(opened);
  expect(target.hostname).toBe("www.facebook.com");
  expect(target.searchParams.get("u")).toMatch(/\/ads\/31\.html$/);
  expect(target.searchParams.get("quote")).toContain("كومبوند الربوة");
});
