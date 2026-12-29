import { test, expect } from "@playwright/test";

test("unauthenticated visit to /admin redirects to /sign-in", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("unauthenticated visit to /student redirects to /sign-in", async ({ page }) => {
  await page.goto("/student");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("sign-in page renders the email/password form", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
});

test("homepage shows a Sign in link when unauthenticated", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
});
