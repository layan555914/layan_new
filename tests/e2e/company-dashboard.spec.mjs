import { test, expect } from "@playwright/test";

test("legacy company dashboard redirects to the public companies directory", async ({ page }) => {
  await page.goto("/company-dashboard.html");
  await expect(page).toHaveURL(/\/companies\.html$/);
  await expect(page.getByRole("link", { name: "تواصل مع إدارة أسيوط عقار" }).first()).toBeVisible();
  await expect(page.locator("#cdCompanyProfiles")).toHaveCount(0);
});
