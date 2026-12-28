import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { createOfficer, signIn } from "./helpers";

const OFFICER = { email: "officer@college.example", password: "a-long-password" };
const PUBLIC_PAGES = ["/", "/sign-in", "/sign-up", "/forgot-password", "/reset-password?token=x", "/no-such-page"];

test("an officer made by the script can sign in, but can't use student routes", async ({ page }) => {
  await createOfficer(OFFICER.email, OFFICER.password);
  await signIn(page, OFFICER.email, OFFICER.password);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Placement cell" })).toBeVisible();

  const response = await page.request.get("/api/account");
  expect(response.status()).toBe(403);
  expect(await response.json()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
});

test("every page has a new nonce, denies frames and loads without breaking its own policy", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) violations.push(message.text());
  });

  const nonces = new Set<string>();
  for (const path of PUBLIC_PAGES) {
    const response = await page.goto(path, { waitUntil: "networkidle" });
    const headers = response!.headers();
    const csp = headers["content-security-policy"];
    nonces.add(csp.match(/'nonce-([^']+)'/)![1]);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp.match(/script-src [^;]+/)![0]).not.toContain("unsafe-inline");
    expect(headers["x-frame-options"]).toBe("DENY");
  }
  expect(nonces.size).toBe(PUBLIC_PAGES.length);
  expect(violations).toEqual([]);
});

test("the browser refuses injected handlers and script links", async ({ page }) => {
  await page.goto("/sign-in", { waitUntil: "networkidle" });
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<img src="/missing.png" onerror="window.injected = true"><a id="bad" href="javascript:window.injected = true">x</a>`,
    );
    document.querySelector<HTMLAnchorElement>("#bad")!.click();
  });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => "injected" in window)).toBe(false);
});

test("a page on another site can't change anything, and can't frame the app", async ({ page, baseURL }) => {
  // 127.0.0.1 and localhost are different sites to a browser.
  const otherSite = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html");
    response.end(`<h1>Another site</h1><iframe id="f" src="${baseURL}/sign-in"></iframe>`);
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => otherSite.once("listening", resolve));

  try {
    const blocked = page.waitForEvent("console", (message) => /frame-ancestors|X-Frame-Options/i.test(message.text()));
    await page.goto(`http://127.0.0.1:${(otherSite.address() as AddressInfo).port}/`);
    await blocked;

    const target = `${baseURL}/api/auth/forgot-password`;
    const answer = page.waitForResponse(target);
    await page.evaluate(async (url) => {
      await fetch(url, { method: "POST", mode: "no-cors", credentials: "include", body: '{"email":"a@b.example"}' });
    }, target);
    expect((await answer).status()).toBe(403);
  } finally {
    otherSite.close();
  }
});

test("API answers may not run anything", async ({ request }) => {
  const response = await request.get("/api/account");
  expect(response.status()).toBe(401);
  expect(response.headers()["content-security-policy"]).toContain("default-src 'none'");
});
