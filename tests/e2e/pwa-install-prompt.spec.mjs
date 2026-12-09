import { test, expect } from "@playwright/test";

test("native install prompt dismissal keeps the install action visible; acceptance and appinstalled hide it", async ({ page }) => {
  await page.goto("/");
  const banner = page.locator("#installAppBanner");
  const install = page.locator("#installAppBtn");
  await expect(banner).toBeVisible();
  await expect(install).toBeVisible();

  const dispatchPrompt = (outcome, rejectPrompt = false) => page.evaluate(({ value, fail }) => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = () => {
      window.__asyutInstallPromptCalls = (window.__asyutInstallPromptCalls || 0) + 1;
      return fail ? Promise.reject(new Error("Install prompt unavailable")) : Promise.resolve();
    };
    event.userChoice = Promise.resolve({ outcome: value });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }, { value: outcome, fail: rejectPrompt });

  expect(await dispatchPrompt("dismissed", true)).toBe(true);
  await install.click();
  await expect(banner).toBeVisible();

  expect(await dispatchPrompt("dismissed")).toBe(true);
  await install.click();
  await expect(banner).toBeVisible();

  expect(await dispatchPrompt("accepted")).toBe(true);
  await install.click();
  await expect(banner).toBeHidden();
  expect(await page.evaluate(() => window.__asyutInstallPromptCalls)).toBe(3);

  // The browser may report installation independently of the prompt result.
  await dispatchPrompt("dismissed");
  await expect(banner).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(banner).toBeHidden();
});
