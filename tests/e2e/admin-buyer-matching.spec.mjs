import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";

const SUPABASE = "https://wisnmlbefdrkcbbqvdlg.supabase.co";
const ADMIN_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

test("admin buyer matching respects structured purpose and ranks compatible properties", async ({ page }) => {
  const state = { offerQueries: [], intakeCalls: 0 };
  const user = {
    id: ADMIN_ID,
    email: "buyer-matching-admin@example.invalid",
    email_confirmed_at: "2026-11-01T00:00:00Z",
    app_metadata: {},
    user_metadata: {}
  };
  const buyerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const towerBuyerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const assignmentBuyerId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const anyTypeBuyerId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const installmentBuyerId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
  const buyer = {
    id: buyerId,
    contact_name: "عميل اختبار المطابقة",
    contact_phone: "01012345678",
    status: "pending",
    created_at: "2026-12-06T08:00:00Z",
    payload: {
      property_type: "شقة",
      request_purpose: "إيجار",
      city: "مدينة أسيوط",
      area: "فريال",
      max_total_price: 12000,
      max_upfront: 0,
      max_monthly_installment: 5000,
      min_bedrooms: 2,
      notes: "قريب من المواصلات"
    }
  };
  const towerBuyer = {
    id: towerBuyerId,
    contact_name: "عميل يبحث عن عمارة",
    contact_phone: "01012345679",
    status: "pending",
    created_at: "2026-12-06T08:05:00Z",
    payload: {
      property_type: "عمارة سكنية",
      request_purpose: "شراء",
      city: "",
      area: "",
      max_total_price: 0,
      max_upfront: 0,
      max_monthly_installment: 0,
      min_bedrooms: 0,
      notes: ""
    }
  };
  const assignmentBuyer = {
    id: assignmentBuyerId,
    contact_name: "عميل يبحث عن تنازل",
    contact_phone: "01012345680",
    status: "pending",
    created_at: "2026-12-06T08:10:00Z",
    payload: {
      property_type: "شقة",
      request_purpose: "تنازل",
      city: "",
      area: "",
      max_total_price: 0,
      max_upfront: 150000,
      max_monthly_installment: 0,
      min_bedrooms: 0,
      notes: ""
    }
  };
  const anyTypeBuyer = {
    id: anyTypeBuyerId,
    contact_name: "عميل يبحث عن أي نوع",
    contact_phone: "01012345681",
    status: "pending",
    created_at: "2026-12-06T08:15:00Z",
    payload: {
      property_type: "أي نوع",
      request_purpose: "شراء",
      city: "",
      area: "",
      max_total_price: 0,
      max_upfront: 0,
      max_monthly_installment: 0,
      min_bedrooms: 0,
      notes: ""
    }
  };
  const installmentBuyer = {
    id: installmentBuyerId,
    contact_name: "عميل يبحث عن تمليك بالتقسيط",
    contact_phone: "01012345682",
    status: "pending",
    created_at: "2026-12-06T08:20:00Z",
    payload: {
      property_type: "شقة",
      request_purpose: "تمليك بالتقسيط",
      city: "مدينة أسيوط",
      area: "فريال",
      max_total_price: 350000,
      max_upfront: 0,
      max_monthly_installment: 15000,
      min_bedrooms: 2,
      notes: ""
    }
  };
  const offers = [
    {
      id: 101, title: "شقة فريال للإيجار", property_type: "شقة",
      listing_purpose: "إيجار", city: "أسيوط", governorate: "أسيوط",
      area: "فريال", total_price: 10000, price_on_request: false,
      paid_amount: 0, assignment_fee: 0, monthly_installment: 0,
      bedrooms: 3, status: "available", created_at: "2026-12-05T10:00:00Z"
    },
    {
      id: 102, title: "شقة فريال للبيع", property_type: "شقة",
      listing_purpose: "بيع", city: "أسيوط", governorate: "أسيوط",
      area: "فريال", total_price: 9000, price_on_request: false,
      paid_amount: 0, assignment_fee: 0, monthly_installment: 0,
      bedrooms: 3, status: "available", created_at: "2026-12-05T11:00:00Z"
    },
    {
      id: 103, title: "شقة بياناتها ناقصة", property_type: "شقة",
      listing_purpose: "إيجار", city: null, governorate: "أسيوط", area: null,
      total_price: 11000, price_on_request: false,
      paid_amount: 0, assignment_fee: 0, monthly_installment: null,
      bedrooms: null, status: "available", created_at: "2026-12-05T09:00:00Z"
    },
    {
      id: 104, title: "برج سكني للبيع", property_type: "برج",
      listing_purpose: "بيع", city: "أسيوط", governorate: "أسيوط",
      area: "الهضبة", total_price: 0, price_on_request: true,
      paid_amount: 0, assignment_fee: 0, monthly_installment: 0,
      bedrooms: null, status: "available", created_at: "2026-12-05T12:00:00Z"
    },
    {
      id: 105, title: "فيلا للبيع", property_type: "فيلا",
      listing_purpose: "بيع", city: "أسيوط", governorate: "أسيوط",
      area: "الهضبة", total_price: 0, price_on_request: true,
      paid_amount: 0, assignment_fee: 0, monthly_installment: 0,
      bedrooms: null, status: "available", created_at: "2026-12-05T13:00:00Z"
    },
    {
      id: 106, title: "شقة للتنازل - إجمالي المدفوع شامل المقدم", property_type: "شقة",
      listing_purpose: "تنازل", city: "مدينة أسيوط", governorate: "أسيوط",
      area: "فريال", total_price: 200000, price_on_request: false,
      down_payment: 50000, paid_amount: 100000, assignment_fee: 10000,
      monthly_installment: 0, bedrooms: 2, status: "available", created_at: "2026-12-05T14:00:00Z"
    },
    {
      id: 107, title: "شقة فريال للبيع - التقسيط غير مسجل", property_type: "شقة",
      listing_purpose: "بيع", city: "مدينة أسيوط", governorate: "أسيوط",
      area: "فريال", total_price: 250000, price_on_request: false,
      paid_amount: 0, assignment_fee: 0, monthly_installment: 0,
      bedrooms: 2, status: "available", created_at: "2026-12-05T15:00:00Z"
    }
  ];
  const reply = (route, body, status = 200) => route.fulfill({
    status, contentType: "application/json", body: JSON.stringify(body)
  });

  await page.route(SUPABASE + "/**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();

    if (path === "/auth/v1/otp") return reply(route, {});
    if (path === "/auth/v1/verify") return reply(route, {
      access_token: "buyer-matching-admin-token",
      refresh_token: "buyer-matching-admin-refresh",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user
    });
    if (path === "/auth/v1/user") return reply(route, user);
    if (path.startsWith("/auth/v1/")) return reply(route, {});

    if (path.startsWith("/rest/v1/rpc/")) {
      const name = path.split("/").pop();
      if (name === "layan_is_admin") return reply(route, true);
      if (name === "layan_admin_whoami") return reply(route, "owner");
      if (name === "layan_admin_activity_summary") {
        return reply(route, {
          visitors: 0, visits: 0, contacts: 0, new_users: 0,
          by_region: [], by_page: [], top_listings: [], by_day: []
        });
      }
      return reply(route, []);
    }

    if (path === "/functions/v1/guest-intake" && method === "POST") {
      state.intakeCalls += 1;
      return reply(route, {
        role: "owner", properties: [], buyers: [buyer, towerBuyer, assignmentBuyer, anyTypeBuyer, installmentBuyer],
        buyerPublicationCandidates: [], buyerOffers: []
      });
    }

    if (path === "/rest/v1/property_offers" && method === "GET") {
      state.offerQueries.push(url.search);
      return reply(route, offers);
    }

    if (method === "GET") return reply(route, []);
    return route.fulfill({ status: 204, body: "" });
  });

  await page.goto("/admin.html");
  await expect(page.locator("#adminConsole")).toBeHidden();
  await page.locator("#adminEmail").fill(user.email);
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminOtpCode")).toBeVisible();
  await page.locator("#adminOtpCode").fill("123456");
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminConsole")).toBeVisible();

  await page.locator("[data-view='guest-intake']").click();
  const card = page.locator("[data-guest-buyer='" + buyerId + "']");
  await expect(card).toBeVisible();
  await expect(card).toContainText("الغرض: إيجار");
  await card.locator(".agi-match-panel > summary").click();
  await expect(card.locator(".agi-match-card").first()).toBeVisible();
  await expect(card.locator(".agi-match-card")).toHaveCount(2);
  await expect(card.locator(".agi-match-card").nth(0)).toContainText("شقة فريال للإيجار");
  await expect(card.locator(".agi-match-card").nth(1)).toContainText("شقة بياناتها ناقصة");
  await expect(card.locator(".agi-match-card").filter({ hasText: "شقة فريال للبيع" })).toHaveCount(0);
  await expect(card.locator(".agi-match-score")).toHaveText(["100%", "84%"]);
  await expect(card.locator(".agi-match-card").nth(1).locator(".agi-match-chip.is-unknown").filter({ hasText: "المركز / المدينة" })).toHaveCount(1);
  await expect(card.locator(".agi-match-card").nth(1).locator(".agi-match-chip.is-unknown").filter({ hasText: "المنطقة" })).toHaveCount(1);
  await expect(card.locator(".agi-match-card").nth(1).locator(".agi-match-chip.is-unknown").filter({ hasText: "القسط الشهري" })).toHaveCount(1);

  const towerCard = page.locator("[data-guest-buyer='" + towerBuyerId + "']");
  await expect(towerCard).toBeVisible();
  await towerCard.locator(".agi-match-panel > summary").click();
  await expect(towerCard.locator(".agi-match-card")).toHaveCount(1);
  await expect(towerCard.locator(".agi-match-card")).toContainText("برج سكني للبيع");
  await expect(towerCard.locator(".agi-match-card")).not.toContainText("فيلا للبيع");

  const assignmentCard = page.locator("[data-guest-buyer='" + assignmentBuyerId + "']");
  await expect(assignmentCard).toBeVisible();
  await assignmentCard.locator(".agi-match-panel > summary").click();
  await expect(assignmentCard.locator(".agi-match-card")).toHaveCount(1);
  await expect(assignmentCard.locator(".agi-match-card")).toContainText("شقة للتنازل - إجمالي المدفوع شامل المقدم");
  await expect(assignmentCard.locator(".agi-match-score")).toHaveText("100%");
  await expect(assignmentCard.locator(".agi-match-chip.is-pass").filter({ hasText: "المبلغ المتاح مقدمًا" })).toHaveCount(1);

  const anyTypeCard = page.locator("[data-guest-buyer='" + anyTypeBuyerId + "']");
  await expect(anyTypeCard).toBeVisible();
  await anyTypeCard.locator(".agi-match-panel > summary").click();
  await expect(anyTypeCard.locator(".agi-match-card")).toHaveCount(4);
  await expect(anyTypeCard.locator(".agi-match-card").filter({ hasText: "فيلا للبيع" })).toHaveCount(1);

  const installmentCard = page.locator("[data-guest-buyer='" + installmentBuyerId + "']");
  await expect(installmentCard).toBeVisible();
  await installmentCard.locator(".agi-match-panel > summary").click();
  await expect(installmentCard.locator(".agi-match-card")).toHaveCount(2);
  await expect(installmentCard.locator(".agi-match-card").filter({ hasText: "شقة فريال للبيع - التقسيط غير مسجل" })).toHaveCount(1);
  await expect(installmentCard.locator(".agi-match-chip.is-unknown").filter({ hasText: "إمكانية التقسيط" })).toHaveCount(2);
  await expect(installmentCard.locator(".agi-match-score")).toHaveText(["98%", "98%"]);

  mkdirSync("test-results/visual-review", { recursive: true });
  const viewport = page.viewportSize();
  const device = viewport && viewport.width < 600 ? "mobile" : "desktop";
  await page.screenshot({
    path: "test-results/visual-review/admin-buyer-matching-" + device + ".png",
    fullPage: true
  });
  await expect.poll(() => state.intakeCalls).toBeGreaterThan(0);
  await expect.poll(() => state.offerQueries.length).toBeGreaterThan(0);
  expect(state.offerQueries.some(query => query.includes("status=eq.available"))).toBe(true);
});
