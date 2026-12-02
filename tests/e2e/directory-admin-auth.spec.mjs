import { test, expect } from "@playwright/test";

test("directory admin sign-in requests a six-digit email OTP and never asks for a password", async ({ page }) => {
  let requestedOtp = null;
  await page.route(/\/auth\/v1\/otp$/, async route => {
    requestedOtp = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.goto("/directory-admin.html");
  await expect(page.locator("#dirAdminLoginPanel")).toBeVisible();
  await expect(page.locator("#dirAdminPassword")).toHaveCount(0);
  await expect(page.locator("#dirAdminOtpField")).toBeHidden();

  await page.locator("#dirAdminEmail").fill("admin@example.test");
  await page.locator("#dirAdminLoginSubmit").click();

  await expect(page.locator("#dirAdminOtpField")).toBeVisible();
  await expect(page.locator("#dirAdminOtpCode")).toHaveAttribute("maxlength", "6");
  await expect(page.locator("#dirAdminEmail")).toHaveAttribute("readonly", "");
  await expect.poll(() => requestedOtp).toMatchObject({
    email: "admin@example.test",
    create_user: false
  });
});
