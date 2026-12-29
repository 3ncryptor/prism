import { test, expect } from "@playwright/test";

test("homepage renders", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Every student checked against every job.");

  await page.getByLabel("CGPA at least").fill("7.5");
  await expect(page.getByText("119", { exact: true })).toBeVisible();
});
