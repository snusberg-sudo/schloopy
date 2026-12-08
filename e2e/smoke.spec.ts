import { expect, test } from "@playwright/test";

test("the app is served with its title", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Schloopy");
});

for (const scheme of ["light", "dark"] as const) {
  test(`data-theme follows prefers-color-scheme: ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(ground).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(8, 9, 10)");
  });
}
