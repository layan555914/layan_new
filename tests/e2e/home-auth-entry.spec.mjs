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
