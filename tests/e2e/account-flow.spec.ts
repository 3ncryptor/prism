import { expect, test } from "@playwright/test";
import { latestEmailLink, signIn } from "./helpers";

const EMAIL = "asha@college.example";
const FIRST_PASSWORD = "first-password";
const SECOND_PASSWORD = "second-password";

/** One test, because each step needs the one before it. */
test("sign up, verify, sign in, get blocked, reset, and lose the old session", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const alert = page.locator("#signin-error");

  await test.step("sign up and verify", async () => {
    await page.goto("/sign-up");
    await page.getByLabel("Name").fill("Asha <img src=x onerror=alert(1)>");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password", { exact: true }).fill(FIRST_PASSWORD);
    await page.getByLabel("Confirm password").fill(FIRST_PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("status")).toContainText("Check your email");

    await signIn(page, EMAIL, FIRST_PASSWORD);
    await expect(alert).toContainText("isn't verified");

    await page.goto(await latestEmailLink("verify-email"));
    await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();
  });

  // A second device, which must be signed out by the reset.
  const oldDevice = await browser.newContext({ baseURL });
  const oldPage = await oldDevice.newPage();
  await test.step("sign in on another device", async () => {
    await signIn(oldPage, EMAIL, FIRST_PASSWORD);
    await expect(oldPage).toHaveURL(/\/student$/);
    expect((await oldDevice.request.get("/api/account")).status()).toBe(200);
  });

  await test.step("the sixth wrong attempt is blocked, and so is the right password", async () => {
    for (let attempt = 1; attempt <= 5; attempt++) {
      await signIn(page, EMAIL, `wrong-${attempt}`);
      await expect(page).toHaveURL(/error=1/);
      await expect(alert).toHaveText("Invalid email or password.");
    }
    await signIn(page, EMAIL, "wrong-6");
    await expect(page).toHaveURL(/error=3/);
    await expect(alert).toContainText("Too many failed attempts");
    await signIn(page, EMAIL, FIRST_PASSWORD);
    await expect(alert).toContainText("Too many failed attempts");
  });

  await test.step("reset the password", async () => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toBeVisible();

    await page.goto(await latestEmailLink("reset-password"));
    await page.getByLabel("New password", { exact: true }).fill(SECOND_PASSWORD);
    await page.getByLabel("Confirm new password").fill(SECOND_PASSWORD);
    await page.getByRole("button", { name: "Reset password" }).click();
    await expect(page.getByRole("status")).toContainText("has been reset");
  });

  await test.step("the old session is refused by the API and the pages", async () => {
    expect((await oldDevice.request.get("/api/account")).status()).toBe(401);
    await oldPage.goto("/student");
    await expect(oldPage).toHaveURL(/\/sign-in/);
    await oldDevice.close();
  });

  await test.step("the new password works from an address that isn't blocked", async () => {
    const otherAddress = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-forwarded-for": "198.51.100.7" } });
    const otherPage = await otherAddress.newPage();
    await signIn(otherPage, EMAIL, SECOND_PASSWORD);
    await expect(otherPage).toHaveURL(/\/student$/);
    await otherAddress.close();
  });
});
