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

test("mobile header install action moves slightly left", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const banner = page.locator("header.topbar > .brand-install-group > .install-app-banner");
  await expect(page.locator("#installAppBtn")).toBeVisible();
  await expect.poll(() => banner.evaluate(el => getComputedStyle(el).transform))
    .toBe("matrix(1, 0, 0, 1, -4, 0)");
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

  await expect(page.locator("header.topbar .top-actions #loginBtn")).toHaveCSS("grid-row", "1");
  await expect(page.locator("header.topbar nav")).toHaveCSS("display", "grid");
  const columns = await page.locator("header.topbar nav").evaluate(el =>
    getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
  );
  expect(columns).toBe(2);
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


test("mobile install action stays fully inside legacy and shared page headers", async ({ page }) => {
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ["/companies.html", "/offers.html", "/directory.html", "/marketplace.html", "/about.html"]) {
      await page.goto(path);
      const banner = page.locator(
        "header.topbar > .brand-install-group > .install-app-banner, " +
        "header.info-topbar > .brand-install-group > .install-app-banner, " +
        "header.app-install-topbar > .brand-install-group > .install-app-banner"
      );
      await expect(page.locator("#installAppBtn")).toBeVisible();
      const bounds = await banner.evaluate(el => {
        const group = el.parentElement;
        const brand = group.querySelector(":scope > .brand, :scope > .info-brand");
        const button = el.querySelector("#installAppBtn").getBoundingClientRect();
        const install = el.getBoundingClientRect();
        const groupRect = group.getBoundingClientRect();
        const brandRect = brand.getBoundingClientRect();
        return {
          buttonLeft: button.left,
          buttonRight: button.right,
          groupLeft: groupRect.left,
          groupRight: groupRect.right,
          installLeft: install.left,
          installRight: install.right,
          brandLeft: brandRect.left,
          brandRight: brandRect.right,
          overlap: brandRect.left < install.right && install.left < brandRect.right,
          viewportWidth: window.innerWidth
        };
      });
      expect(bounds.buttonLeft).toBeGreaterThanOrEqual(0);
      expect(bounds.buttonRight).toBeLessThanOrEqual(bounds.viewportWidth);
      expect(bounds.installLeft).toBeGreaterThanOrEqual(bounds.groupLeft - 1);
      expect(bounds.installRight).toBeLessThanOrEqual(bounds.groupRight + 1);
      expect(bounds.overlap).toBe(false);
    }
  }
});


test("homepage mobile actions and navigation are arranged in balanced pairs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const nav = page.locator("header.topbar nav");
  await page.locator("#adminDashboardLink").evaluate(el => { el.hidden = false; });
  await expect.poll(() => nav.evaluate(el =>
    getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
  )).toBe(2);

  const knowMore = await nav.locator('a[href$="know-more.html"]').boundingBox();
  const favorites = await nav.locator('a[href$="favorites.html"]').boundingBox();
  expect(knowMore).not.toBeNull();
  expect(favorites).not.toBeNull();
  expect(Math.abs(knowMore.y - favorites.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(knowMore.x - favorites.x)).toBeGreaterThan(20);

  // Public visitors should see Favorites paired with Know more, with Directory centered below.
  await page.locator("#adminDashboardLink").evaluate(el => { el.hidden = true; });
  await expect(nav).not.toHaveClass(/has-admin-entry/);
  const publicKnowMore = await nav.locator('a[href$="know-more.html"]').boundingBox();
  const publicFavorites = await nav.locator('a[href$="favorites.html"]').boundingBox();
  const directory = await nav.locator('a[href$="directory.html"]').boundingBox();
  expect(publicKnowMore).not.toBeNull();
  expect(publicFavorites).not.toBeNull();
  expect(directory).not.toBeNull();
  expect(Math.abs(publicKnowMore.y - publicFavorites.y)).toBeLessThanOrEqual(1);
  expect(directory.y).toBeGreaterThan(publicKnowMore.y);

  const myListings = page.locator("#myListingsLink");
  await myListings.evaluate(el => { el.hidden = false; });
  await expect.poll(() => myListings.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.gridColumn, style.gridRowStart, style.justifySelf].join("|");
  })).toBe("1 / -1|2|center");
  const actions = await page.locator("header.topbar .top-actions").boundingBox();
  const listing = await myListings.boundingBox();
  expect(listing).not.toBeNull();
  expect(listing.x).toBeGreaterThan(actions.x);
  expect(listing.x + listing.width).toBeLessThan(actions.x + actions.width);
});


test("public pages share the full install action and balanced two-column mobile navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const routes = [
    "/", "/offers.html", "/companies.html", "/directory.html",
    "/marketplace.html", "/featured.html", "/price-guide.html",
    "/know-more.html", "/about.html", "/terms.html", "/privacy.html"
  ];

  for (const route of routes) {
    await page.goto(route);
    const install = page.locator("#installAppBtn");
    await expect(install).toContainText("تثبيت التطبيق");

    const groupedInstall = page.locator(
      "header.topbar .brand-install-group #installAppBtn, " +
      "header.info-topbar .brand-install-group #installAppBtn, " +
      "header.app-install-topbar .brand-install-group #installAppBtn"
    );
    await expect(groupedInstall).toHaveCount(1);

    const nav = page.locator(
      "header.topbar nav, header.info-topbar nav, header.app-install-topbar nav"
    ).first();
    await expect(nav).toBeVisible();
    await expect.poll(() => nav.evaluate(el =>
      getComputedStyle(el).gridTemplateColumns.trim().split(/\\s+/).length
    )).toBe(2);
  }
});
