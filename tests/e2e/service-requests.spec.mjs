import { test, expect } from "@playwright/test";

test("customer can explore the private service request flow without submitting real data in preview", async ({ page }) => {
  const intakeRequests = [];
  page.on("request", request => {
    if (request.url().includes("/functions/v1/service-matching-intake")) intakeRequests.push(request.url());
  });

  await page.goto("/service-requests.html");
  await expect(page.locator(".service-hero h1")).toContainText("محتاج خدمة أو شركة");
  await expect(page.locator("#serviceRequestForm")).toBeVisible();
  await expect(page.locator("#serviceRequestForm")).toHaveAttribute("data-intake-enabled", "true");
  await expect(page.locator("#serviceRequestForm button[type='submit']")).toBeEnabled();
  await expect(page.locator("#serviceRequestForm input[name='public_board_consent']")).toHaveCount(1);
  await expect(page.locator("#serviceRequestForm input[name='public_board_consent']")).not.toBeChecked();

  // The service categories and project-only fields change with the selected request type.
  await page.locator('[data-kind="developer"]').click();
  await expect(page.locator("#serviceKind")).toHaveValue("developer");
  await expect(page.locator("#serviceCategory")).toContainText("مطور مشروع سكني");
  await expect(page.locator("#serviceCategory")).toContainText("مطور مشروع تجاري");
  await expect(page.locator("#projectSizeLabel")).toBeVisible();

  await page.locator('[data-kind="company"]').click();
  await expect(page.locator("#serviceKind")).toHaveValue("company");
  await expect(page.locator("#serviceCategory")).toContainText("شركة تشطيبات");
  await expect(page.locator("#serviceCategory")).toContainText("شركة عقارية");
  await expect(page.locator("#projectSizeLabel")).toBeHidden();

  await page.locator('[data-kind="finishing"]').click();
  await expect(page.locator("#serviceKind")).toHaveValue("finishing");
  await expect(page.locator("#serviceCategory")).toContainText("تشطيب شقة");
  await expect(page.locator("#serviceCategory")).toContainText("سباكة");
  await expect(page.locator("#serviceCategory")).toContainText("نقاشة ودهانات");
  await expect(page.locator("#projectSizeLabel")).toBeVisible();

  // WhatsApp is the preferred follow-up option; phone and either remain available.
  await expect(page.locator('[name="contact_preference"]')).toHaveValue("whatsapp");
  await expect(page.locator('[name="contact_preference"] option[value="phone"]')).toContainText("مكالمة هاتفية");
  await expect(page.locator('[name="contact_preference"] option[value="either"]')).toContainText("أي طريقة مناسبة");

  // Even a programmatic submit event must not reach the backend from this preview.
  await page.locator("#serviceRequestForm").evaluate(form => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  expect(intakeRequests).toHaveLength(0);

  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth
  }));
  const overflow = await page.evaluate(() => [...document.querySelectorAll("body *")].map(el => ({tag:el.tagName, id:el.id, className:typeof el.className === "string" ? el.className : "", left:Math.round(el.getBoundingClientRect().left), right:Math.round(el.getBoundingClientRect().right), width:Math.round(el.getBoundingClientRect().width)})).filter(el => el.left < -1 || el.right > document.documentElement.clientWidth + 1).sort((a,b)=>b.right-a.right).slice(0,20));
  expect(dimensions.scrollWidth, JSON.stringify(overflow)).toBeLessThanOrEqual(dimensions.clientWidth + 1);
});

test("marketplace provides a direct route to request a service or company", async ({ page }) => {
  await page.route("https://wisnmlbefdrkcbbqvdlg.supabase.co/**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: "[]"
  }));
  await page.goto("/marketplace.html");
  const link = page.getByRole("link", { name: "اطلب خدمة أو شركة" });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "./service-requests.html");
  await link.click();
  await expect(page).toHaveURL(/\/service-requests\.html$/);
  await expect(page.locator("#serviceRequestForm")).toHaveAttribute("data-intake-enabled", "true");
  await expect(page.locator("#serviceRequestForm button[type='submit']")).toBeEnabled();
});
