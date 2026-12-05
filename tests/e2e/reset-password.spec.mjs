import { test, expect } from "@playwright/test";

test("legacy password recovery route is retired and directs users to email OTP", async ({ page }) => {
  await page.goto("/reset-password.html");
  await expect(page.getByRole("heading", { name: "أسيوط عقار تستخدم كود التحقق فقط" })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: "العودة إلى المنصة وتسجيل الدخول بالكود" })).toHaveAttribute("href", "/");
});
