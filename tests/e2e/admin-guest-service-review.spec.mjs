import { test, expect } from "@playwright/test";

const SUPABASE = "https://wisnmlbefdrkcbbqvdlg.supabase.co";
const OWNER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OWNER_EMAIL = "guest-service-review-owner@example.invalid";
const APPROVE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const REJECT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function serviceRow(id, title, consent = false) {
  return {
    id,
    payload: {
      category: "مواد البناء والتشطيب",
      listing_type: "خدمة",
      title,
      description: "خدمة تجريبية لاختبار المراجعة والنشر من لوحة الإدارة.",
      city: "مدينة أسيوط",
      area: "فريال",
      details: { التخصص: "تشطيبات" }
    },
    contact_name: "مقدم خدمة تجريبي",
    contact_phone: "01012345678",
    whatsapp: "01012345678",
    contact_public_consent: consent,
    image_urls: [],
    created_at: "2026-12-07T08:00:00.000Z",
    status: "pending"
  };
}

async function installAdminMocks(page, role = "owner") {
  const user = {
    id: OWNER_ID,
    email: OWNER_EMAIL,
    created_at: "2026-12-01T08:00:00.000Z",
    email_confirmed_at: "2026-12-01T08:00:00.000Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {}
  };
  const state = {
    services: [
      serviceRow(APPROVE_ID, "خدمات تشطيب للاعتماد", false),
      serviceRow(REJECT_ID, "خدمات صيانة للرفض", true)
    ],
    reviewCalls: [],
    publicListingWrites: [],
    adminListCalls: 0
  };
  const reply = (route, body, status = 200) => route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body)
  });

  page.on("dialog", dialog => dialog.accept());

  await page.route(SUPABASE + "/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();

    if (path === "/auth/v1/otp" && method === "POST") return reply(route, {});
    if (path === "/auth/v1/verify" && method === "POST") return reply(route, {
      access_token: "guest-service-review-admin-token",
      refresh_token: "guest-service-review-admin-refresh",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user
    });
    if (path === "/auth/v1/user" && method === "GET") return reply(route, user);
    if (path.startsWith("/auth/v1/")) return reply(route, {});

    if (path.startsWith("/rest/v1/rpc/")) {
      const name = path.split("/").pop();
      if (name === "layan_is_admin") return reply(route, true);
      if (name === "layan_admin_whoami") return reply(route, role);
      if (name === "layan_admin_activity_summary") return reply(route, {
        visitors: 0, visits: 0, contacts: 0, new_users: 0,
        by_region: [], by_page: [], top_listings: [], by_day: []
      });
      return reply(route, []);
    }

    if (path === "/functions/v1/guest-intake" && method === "POST") {
      const payload = request.postDataJSON();
      if (payload.action === "admin-list") {
        state.adminListCalls += 1;
        return reply(route, {
          role,
          properties: [],
          services: state.services.filter(row => row.status === "pending"),
          buyers: [],
          buyerPublicationCandidates: [],
          buyerOffers: []
        });
      }
      if (payload.action === "admin-review-service") {
        state.reviewCalls.push(payload);
        const row = state.services.find(item => item.id === payload.id);
        if (!row || row.status !== "pending") return reply(route, { error: "طلب الخدمة تمت مراجعته بالفعل." }, 409);
        row.status = payload.decision === "approve" ? "approved" : "rejected";
        return reply(route, {
          status: row.status,
          listing_id: payload.decision === "approve" ? "dddddddd-dddd-4ddd-8ddd-dddddddddddd" : undefined,
          temporary_file_cleanup_pending: false
        });
      }
      return reply(route, { error: "Unexpected admin action." }, 400);
    }

    if (path === "/rest/v1/marketplace_listings" && method === "POST") {
      state.publicListingWrites.push(request.postDataJSON());
      return reply(route, { message: "Admin browser must publish through the moderated Edge Function." }, 403);
    }
    if (path.startsWith("/rest/v1/")) return reply(route, []);
    return reply(route, {});
  });

  await page.goto("/admin.html");
  await expect(page.locator("#adminConsole")).toBeHidden();
  await page.locator("#adminEmail").fill(OWNER_EMAIL);
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminOtpCode")).toBeVisible();
  await page.locator("#adminOtpCode").fill("123456");
  await page.locator("#adminLoginSubmit").click();
  await expect(page.locator("#adminConsole")).toBeVisible();
  await page.locator("[data-view='guest-intake']").click();

  return state;
}

test("owner can approve and reject guest service ads only after opening their private details", async ({ page }) => {
  const state = await installAdminMocks(page, "owner");
  const approveCard = page.locator('[data-guest-service="' + APPROVE_ID + '"]');
  const rejectCard = page.locator('[data-guest-service="' + REJECT_ID + '"]');

  await expect(approveCard).toBeVisible();
  await expect(rejectCard).toBeVisible();
  await expect(page.locator("[data-guest-service-count]")).toHaveText("2");

  await approveCard.locator('[data-guest-service-decision="approve"]').click();
  await expect(page.locator("[data-guest-status]")).toContainText("افتح التفاصيل الكاملة");
  expect(state.reviewCalls).toHaveLength(0);

  await approveCard.locator("details.agi-review-details > summary").click();
  await expect(approveCard.locator('a[href^="tel:"]')).toBeVisible();
  await expect(approveCard).toContainText("لا؛ سيظل الرقم مخفيًا");
  await approveCard.locator('[data-guest-service-decision="approve"]').click();

  await expect.poll(() => state.reviewCalls.length).toBe(1);
  expect(state.reviewCalls[0]).toMatchObject({ action: "admin-review-service", id: APPROVE_ID, decision: "approve" });
  await expect(approveCard).toHaveCount(0);

  await rejectCard.locator("details.agi-review-details > summary").click();
  await expect(rejectCard).toContainText("موافقة إظهار رقم التواصل للعامة بعد النشر: نعم");
  await rejectCard.locator('[data-guest-service-decision="reject"]').click();

  await expect.poll(() => state.reviewCalls.length).toBe(2);
  expect(state.reviewCalls[1]).toMatchObject({ action: "admin-review-service", id: REJECT_ID, decision: "reject" });
  await expect(rejectCard).toHaveCount(0);
  expect(state.publicListingWrites).toHaveLength(0);
  await expect.poll(() => state.adminListCalls).toBeGreaterThan(1);
});

test("non-owner admin can inspect guest services but does not receive publish or reject controls", async ({ page }) => {
  const state = await installAdminMocks(page, "admin");
  const card = page.locator('[data-guest-service="' + APPROVE_ID + '"]');

  await expect(card).toBeVisible();
  await expect(card.locator(".agi-note")).toContainText("النشر النهائي متاح لمالك المنصة");
  await expect(card.locator("[data-guest-service-decision]")).toHaveCount(0);
  await card.locator("details.agi-review-details > summary").click();
  await expect(card.locator('a[href^="tel:"]')).toBeVisible();
  expect(state.reviewCalls).toHaveLength(0);
});
