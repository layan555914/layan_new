import { test, expect } from "@playwright/test";

test("request intake offers optional consent for an anonymized public summary", async ({ page }) => {
  await page.goto("/service-requests.html");
  const consent = page.locator('[name="public_board_consent"]');
  await expect(consent).toBeVisible();
  await expect(consent).not.toBeChecked();
  await expect(page.getByRole("link", { name: /تصفح طلبات العملاء المنشورة/ })).toHaveAttribute("href", "./service-requests-board.html");
});

test("public board renders only sanitized summary fields and never customer contact data", async ({ page }) => {
  await page.route("**/rest/v1/rpc/layan_public_service_request_board", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify([{
      request_id: "safe-id", service_type: "تشطيب شقة", city: "مدينة أسيوط",
      public_summary: "عميل يبحث عن شركة لتشطيب شقة ومقارنة عروض الأسعار.",
      request_status: "قيد المتابعة", published_at: "2026-11-30T08:00:00Z"
    }])
  }));
  await page.goto("/service-requests-board.html");
  await expect(page.locator(".board-card")).toContainText("تشطيب شقة");
  await expect(page.locator(".board-card")).toContainText("مدينة أسيوط");
  await expect(page.locator(".board-card")).not.toContainText("010");
  await expect(page.locator(".board-card")).not.toContainText("@");
});
