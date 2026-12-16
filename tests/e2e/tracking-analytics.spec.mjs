import { test, expect } from "@playwright/test";

const TRACKER_SCRIPT = "/tracking.js?v=20261213-region-bot-filter-1";

async function startTracker(browser, options = {}) {
  const context = await browser.newContext({
    timezoneId: options.timezoneId || "Africa/Cairo",
    userAgent: options.userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
  });
  const page = await context.newPage();

  await page.goto("/404.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    window.LAYAN_CONFIG = {
      SUPABASE_URL: "https://tracking.test",
      SUPABASE_PUBLISHABLE_KEY: "test-publishable-key"
    };
    window.__asyutTrackingTestEvents = [];
    window.fetch = async (_url, options = {}) => {
      window.__asyutTrackingTestEvents.push(JSON.parse(options.body || "{}"));
      return { status: 200 };
    };
  });
  await page.addScriptTag({ url: TRACKER_SCRIPT });

  const getEvents = () => page.evaluate(() => window.__asyutTrackingTestEvents || []);
  return { context, page, getEvents };
}

test("tracking records page views, calls and WhatsApp clicks", async ({ browser }) => {
  const tracker = await startTracker(browser);
  const { context, page, getEvents } = tracker;

  try {
    await expect.poll(async () => (await getEvents()).some(event => event.p_event === "page_view")).toBe(true);
    const pageView = (await getEvents()).find(event => event.p_event === "page_view");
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

    await page.getByText("Test call", { exact: true }).dispatchEvent("click");
    await expect.poll(async () => (await getEvents()).some(event => event.p_event === "contact_call")).toBe(true);

    await page.getByText("Test WhatsApp", { exact: true }).dispatchEvent("click");
    await expect.poll(async () => (await getEvents()).some(event => event.p_event === "contact_whatsapp")).toBe(true);

    // Platform-owned contact numbers are support contacts, not advertiser leads.
    await page.evaluate(() => {
      const platformCall = document.createElement("a");
      platformCall.href = "tel:+201007044265";
      platformCall.textContent = "Platform call";
      platformCall.addEventListener("click", event => event.preventDefault());
      document.body.append(platformCall);

      const platformWhatsApp = document.createElement("a");
      platformWhatsApp.href = "https://wa.me/201024334156";
      platformWhatsApp.textContent = "Platform WhatsApp";
      platformWhatsApp.addEventListener("click", event => event.preventDefault());
      document.body.append(platformWhatsApp);
    });

    await page.getByText("Platform call", { exact: true }).dispatchEvent("click");
    await page.getByText("Platform WhatsApp", { exact: true }).dispatchEvent("click");
    const contactEvents = (await getEvents()).filter(event =>
      event.p_event === "contact_call" || event.p_event === "contact_whatsapp"
    );
    expect(contactEvents).toHaveLength(2);
  } finally {
    await context.close();
  }
});

test("unknown browser time zones are not reported as city names", async ({ browser }) => {
  const tracker = await startTracker(browser, { timezoneId: "America/Los_Angeles" });
  try {
    await expect.poll(async () => (await tracker.getEvents()).some(event => event.p_event === "page_view")).toBe(true);
    const pageView = (await tracker.getEvents()).find(event => event.p_event === "page_view");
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
    expect(await tracker.getEvents()).toHaveLength(0);
  } finally {
    await tracker.context.close();
  }
});
