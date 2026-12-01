import { test, expect } from "@playwright/test";

test("buyer publication consent applies only to the request where the visitor selected it", async ({ page }) => {
  const submissions = [];

  await page.route("**.supabase.co/**", async route => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname === "/functions/v1/guest-intake" && request.method() === "POST") {
      const payload = request.postDataJSON();
      submissions.push(payload);
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ id: "e2e-buyer-" + submissions.length, status: "pending" })
      });
    }

    if (url.pathname.startsWith("/rest/v1/")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }

    if (url.pathname.startsWith("/auth/v1/")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    }

    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.goto("/offers.html");

  const form = page.locator("#buyerPreferenceForm");
  await expect(form).toBeVisible();

  const consent = form.locator('[name="public_listing_consent"]');
  const name = form.locator('[name="contact_name"]');
  const phone = form.locator('[name="contact_phone"]');
  const status = page.locator("#buyerMatchStatus");
  const submit = form.locator('button[type="submit"]');

  await expect(consent).not.toBeChecked();
  await name.fill("زائر اختبار");
  await phone.fill("01012345678");
  await consent.check();
  await submit.click();

  await expect(status).toContainText("وصل طلبك إلى إدارة أسيوط عقار بنجاح");
  await expect(consent).not.toBeChecked();
  await expect(name).toHaveValue("");
  await expect(phone).toHaveValue("");

  await name.fill("زائر طلب ثانٍ");
  await phone.fill("01012345679");
  await submit.click();

  await expect(status).toContainText("وصل طلبك إلى إدارة أسيوط عقار بنجاح");
  expect(submissions).toHaveLength(2);
  expect(submissions[0].action).toBe("submit-buyer");
  expect(submissions[0].payload.public_listing_consent).toBe(true);
  expect(submissions[1].action).toBe("submit-buyer");
  expect(submissions[1].payload.public_listing_consent).toBe(false);
});
