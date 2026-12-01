import { test, expect } from "@playwright/test";

test("company dashboard is read-only and directs representatives to administration", async ({ page }) => {
  await page.goto("/company-dashboard.html");

  await expect(page.getByRole("heading", { name: "إدارة الملف بواسطة إدارة أسيوط عقار" })).toBeVisible();
  await expect(page.getByText("إضافة بيانات الشركة أو النشاط وتعديلها ورفع الصور وإدارة المشروعات والخدمات تتم من خلال إدارة أسيوط عقار فقط.")).toBeVisible();
  await expect(page.getByRole("link", { name: "تواصل مع إدارة أسيوط عقار" })).toHaveAttribute("href", /wa\.me\/201007044265/);
  await expect(page.locator(".cd-team-form")).toHaveCount(0);
  await expect(page.locator("#cdProjectManagementRoot")).toHaveCount(0);
  await expect(page.locator("#cdCompanyProfiles")).toHaveCount(0);
});
