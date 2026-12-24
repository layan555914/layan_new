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


test("homepage mobile navigation uses exactly three rows of three public links", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const nav = page.locator("header.topbar nav");
  const admin = page.locator("#adminDashboardLink");
  await admin.evaluate(el => { el.hidden = false; });
  await expect.poll(() => nav.evaluate(el =>
    getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
  )).toBe(3);

  // Public visitors have nine links. A hidden admin anchor must not occupy a grid cell.
  await admin.evaluate(el => { el.hidden = true; });
  await expect(nav).not.toHaveClass(/has-admin-entry/);
  const layout = await nav.evaluate(el => {
    const visible = [...el.querySelectorAll(":scope > a")].filter(a =>
      !a.hidden && getComputedStyle(a).display !== "none" && a.getBoundingClientRect().width > 0
    );
    const rows = new Map();
    for (const anchor of visible) {
      const y = Math.round(anchor.getBoundingClientRect().top);
      rows.set(y, (rows.get(y) || 0) + 1);
    }
    return { count: visible.length, rows: [...rows.values()] };
  });
  expect(layout.count).toBe(9);
  expect(layout.rows).toHaveLength(3);
  expect(layout.rows.every(count => count === 3)).toBe(true);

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

test("public pages share the full install action and three-column mobile navigation", async ({ page }) => {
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
      getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
    )).toBe(3);
  }
});


test("mobile login and add-property actions have clear icons and equal sizing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  for (const route of ["/", "/offers.html"]) {
    await page.goto(route);
    const login = page.locator("#loginBtn");
    const add = page.locator("#addOfferTop");
    await expect(login).toBeVisible();
    await expect(add).toBeVisible();
    await expect(login.locator("svg.top-action-icon")).toHaveCount(1);
    await expect(add.locator("svg.top-action-icon")).toHaveCount(1);
    for (const icon of [login.locator("svg.top-action-icon"), add.locator("svg.top-action-icon")]) {
      const paint = await icon.evaluate(el => ({
        fill: getComputedStyle(el).fill,
        stroke: getComputedStyle(el).stroke,
        width: getComputedStyle(el).width,
        height: getComputedStyle(el).height
      }));
      expect(paint.fill).toBe("none");
      expect(paint.stroke).not.toBe("none");
      expect(paint.width).toBe("18px");
      expect(paint.height).toBe("18px");
    }
    await expect(login.locator(".top-action-label")).toContainText(/تسجيل الدخول|تسجيل الخروج/);
    await expect(add.locator(".top-action-label")).not.toBeEmpty();

    const loginBox = await login.boundingBox();
    const addBox = await add.boundingBox();
    expect(loginBox).not.toBeNull();
    expect(addBox).not.toBeNull();
    expect(Math.abs(loginBox.width - addBox.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(loginBox.height - addBox.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(loginBox.y - addBox.y)).toBeLessThanOrEqual(1);

    await login.locator(".top-action-label").evaluate(el => { el.textContent = "تسجيل الخروج"; });
    await expect(login.locator("svg.top-action-icon")).toHaveCount(1);
  }
});
