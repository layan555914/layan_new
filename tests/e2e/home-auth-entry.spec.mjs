import { test, expect } from "@playwright/test";

test("homepage keeps one balanced sign-in entry and a clean email-code dialog", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const login = page.locator("#loginBtn");
  const addOffer = page.locator("#addOfferTop");

  await expect(login).toBeVisible();
  await expect(addOffer).toBeVisible();
  await expect(page.locator("header.topbar .top-actions [data-asyut-auth-signup]")).toHaveCount(0);

  const [loginBox, addBox] = await Promise.all([login.boundingBox(), addOffer.boundingBox()]);
  expect(loginBox).not.toBeNull();
  expect(addBox).not.toBeNull();
  expect(Math.abs(loginBox.y - addBox.y)).toBeLessThan(3);
  expect(Math.abs(loginBox.height - addBox.height)).toBeLessThan(3);

  await page.evaluate(() => window.AsyutOpenAuth("login"));
  await expect(page.locator("#authDialog")).toBeVisible();
  await expect(page.locator("#authEmail")).toBeVisible();
  await expect(page.locator("#authOtpCodeField")).toBeHidden();
  await expect(page.locator("#authDialog input[type='password']")).toHaveCount(0);
  await expect(page.locator("#authToggle")).toBeVisible();
});


test("homepage Favorites sits beside Know More on the last mobile menu row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const knowMore = page.locator('header.topbar nav a[href$="know-more.html"]');
  const favorites = page.locator('header.topbar nav a[href$="favorites.html"]');
  await expect(knowMore).toBeVisible();
  await expect(favorites).toBeVisible();

  const [knowMoreBox, favoritesBox] = await Promise.all([
    knowMore.boundingBox(),
    favorites.boundingBox()
  ]);
  expect(knowMoreBox).not.toBeNull();
  expect(favoritesBox).not.toBeNull();
  expect(Math.abs(favoritesBox.y - knowMoreBox.y)).toBeLessThan(3);
  expect(favoritesBox.x + favoritesBox.width / 2).toBeLessThan(
    knowMoreBox.x + knowMoreBox.width / 2
  );
});
