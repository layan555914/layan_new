import { test, expect } from "@playwright/test";

const TRACKER_SCRIPT = "/tracking.js?v=20261213-region-bot-filter-1";
const TRACKER_ORIGIN = "http://127.0.0.1:4173";

async function startTracker(browser, options = {}) {
  const context = await browser.newContext({
    timezoneId: options.timezoneId || "Africa/Cairo",
    userAgent: options.userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
  });
  const page = await context.newPage();
  const events = [];

  await page.route(TRACKER_ORIGIN + "/**", async route => {
    const request = route.request();
    if (request.method() === "POST" &&
        new URL(request.url()).pathname === "/rest/v1/rpc/layan_track_event") {
      events.push(request.postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "null"
      });
      return;
    }
    await route.continue();
  });

  await page.goto("/404.html");
  await page.evaluate(origin => {
    window.LAYAN_CONFIG = {
      SUPABASE_URL: origin,
      SUPABASE_PUBLISHABLE_KEY: "test-publishable-key"
    };
  }, TRACKER_ORIGIN);
  await page.addScriptTag({ url: TRACKER_SCRIPT });

  return { context, page, events };
}

test("tracking records page views, calls and WhatsApp clicks", async ({ browser }) => {
  const tracker = await startTracker(browser);
  const { context, page, events } = tracker;

  try {
    await expect.poll(() => events.some(event => event.p_event === "page_view")).toBe(true);
    const pageView = events.find(event => event.p_event === "page_view");
    expect(pageView.p_region).toBe("مصر · غير محدد");

    await page.evaluate(() => {
      const call = document.createElement("a");
      call.href = "tel:+201001234567";
      call.textContent = "Test call";
      call.addEventListener("click", event => event.preventDefault());
      document.body.append(call);

      const whatsapp = document.createElement("a");
      whatsapp.href = "https://wa.me/201001234567";
      whatsapp.textContent = "Test WhatsApp";
      whatsapp.addEventListener("click", event => event.preventDefault());
      document.body.append(whatsapp);
    });

    await page.getByText("Test call", { exact: true }).click();
    await expect.poll(() => events.some(event => event.p_event === "contact_call")).toBe(true);

    await page.getByText("Test WhatsApp", { exact: true }).click();
    await expect.poll(() => events.some(event => event.p_event === "contact_whatsapp")).toBe(true);
  } finally {
    await context.close();
  }
});

test("unknown browser time zones are not reported as city names", async ({ browser }) => {
  const tracker = await startTracker(browser, { timezoneId: "America/Los_Angeles" });
  try {
    await expect.poll(() => tracker.events.some(event => event.p_event === "page_view")).toBe(true);
    const pageView = tracker.events.find(event => event.p_event === "page_view");
    expect(pageView.p_region).toBe("غير محدد");
    expect(pageView.p_region).not.toContain("Los Angeles");
  } finally {
    await tracker.context.close();
  }
});

test("known crawler user agents are excluded before events are sent", async ({ browser }) => {
  const tracker = await startTracker(browser, {
    userAgent: "Googlebot/2.1 (+http://www.google.com/bot.html)"
  });
  try {
    expect(await tracker.page.evaluate(() => typeof window.AsyutTrack)).toBe("undefined");
    expect(tracker.events).toHaveLength(0);
  } finally {
    await tracker.context.close();
  }
});
