import { test, expect } from "@playwright/test";

test("native install prompt dismissal keeps the install action visible; acceptance and appinstalled hide it", async ({ page }) => {
  await page.goto("/");
  const banner = page.locator("#installAppBanner");
  const install = page.locator("#installAppBtn");
  await expect(banner).toBeVisible();
  await expect(install).toBeVisible();

  const dispatchPrompt = (outcome, rejectPrompt = false) => page.evaluate(({ value, fail }) => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = () => {
      window.__asyutInstallPromptCalls = (window.__asyutInstallPromptCalls || 0) + 1;
      return fail ? Promise.reject(new Error("Install prompt unavailable")) : Promise.resolve();
    };
    event.userChoice = Promise.resolve({ outcome: value });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }, { value: outcome, fail: rejectPrompt });

  expect(await dispatchPrompt("dismissed", true)).toBe(true);
  await install.click();
  await expect(banner).toBeVisible();

  expect(await dispatchPrompt("dismissed")).toBe(true);
  await install.click();
  await expect(banner).toBeVisible();

  expect(await dispatchPrompt("accepted")).toBe(true);
  await install.click();
  await expect(banner).toBeHidden();
  expect(await page.evaluate(() => window.__asyutInstallPromptCalls)).toBe(3);

  // The browser may report installation independently of the prompt result.
  await dispatchPrompt("dismissed");
  await expect(banner).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(banner).toBeHidden();
});

test("mobile header install action moves two small steps right", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const banner = page.locator("header.topbar > .brand-install-group > .install-app-banner");
  await expect(page.locator("#installAppBtn")).toBeVisible();
  await expect.poll(() => banner.evaluate(el => getComputedStyle(el).transform))
    .toBe("matrix(1, 0, 0, 1, 8, 0)");
});



test("mobile homepage header keeps the install action clear of the brand and balances actions/menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const gap = await page.locator("header.topbar > .brand-install-group").evaluate(group => {
    const brand = group.querySelector(":scope > .brand").getBoundingClientRect();
    const install = group.querySelector(":scope > .install-app-banner").getBoundingClientRect();
    return brand.left - install.right;
  });
  expect(gap).toBeGreaterThanOrEqual(8);

  await expect(page.locator("header.topbar .top-actions #loginBtn")).toHaveCSS("grid-row", "2");
  await expect(page.locator("header.topbar nav")).toHaveCSS("display", "grid");
  const columns = await page.locator("header.topbar nav").evaluate(el =>
    getComputedStyle(el).gridTemplateColumns.trim().split(/\\s+/).length
  );
  expect(columns).toBe(3);
});

test("standalone launch never flashes the install action", async ({ browser, request }) => {
  const response = await request.get("/");
  expect(response.ok()).toBeTruthy();
  const html = await response.text();
  expect(html).toMatch(/<div\b(?=[^>]*\bid=["']installAppBanner["'])(?=[^>]*\bhidden(?:\s|>|=))[^>]*>/);

  const context = await browser.newContext();
  await context.addInitScript(() => {
    const browserMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = query => {
      if (query === "(display-mode: standalone)") {
        return {
          matches: true,
          media: query,
          onchange: null,
          addListener() {},
          removeListener() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent() { return true; }
        };
      }
      return browserMatchMedia(query);
    };
  });

  const standalonePage = await context.newPage();
  await standalonePage.goto("/");
  await expect(standalonePage.locator("#installAppBanner")).toBeHidden();
  await context.close();
});
