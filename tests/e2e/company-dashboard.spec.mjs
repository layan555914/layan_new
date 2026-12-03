import { test, expect } from "@playwright/test";

test("company dashboard explains that company and service files are managed by Asyut Aqar admins", async ({ page }) => {
  await page.goto("/company-dashboard.html");

  await expect(page.getByRole("heading", { name: "إدارة ملفات الشركات من خلال إدارة أسيوط عقار" })).toBeVisible();
  await expect(page.locator(".company-join")).toContainText("إضافة ملفات الشركات والأنشطة وتحديث بياناتها ورفع الصور وإضافة المشروعات والخدمات");
  const contact = page.getByRole("link", { name: "تواصل مع إدارة أسيوط عقار" });
  await expect(contact).toBeVisible();
  await expect(contact).toHaveAttribute("href", /^https:\/\/wa\.me\/201024334156\?text=/);
  await expect(page.locator(".company-join a[href='./companies.html']")).toBeVisible();

  for (const selector of [
    "#cdCompanyProfiles", ".cd-team-form", ".cd-project-request-form",
    "#cdProjectUnitsRoot", "#companyManagerDirectForm", "#companyManagerInviteForm",
    "#companyManagerReviewForm", ".directory-media-upload-form"
  ]) {
    await expect(page.locator(selector)).toHaveCount(0);
  }
});

test("company dashboard does not load legacy company self-service scripts", async ({ page }) => {
  await page.goto("/company-dashboard.html");
  const scripts = await page.locator("script[src]").evaluateAll(nodes => nodes.map(node => node.getAttribute("src") || ""));
  expect(scripts.some(src => /company-dashboard\.js|company-project-management\.js|company-project-units\.js/.test(src))).toBe(false);
  await expect(page.locator(".company-join")).toBeVisible();
});
