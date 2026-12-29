import { expect, test } from "@playwright/test";

test("a phone can install Prism: the manifest is public and its icons load", async ({ page, request }) => {
  await page.goto("/sign-in");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(href!)).json();

  expect(manifest).toMatchObject({ name: "Prism", display: "standalone", start_url: "/" });
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.headers()["content-type"]).toBe("image/png");
  }
});

test("without internet, Prism shows its own page and keeps no copy of a real one", async ({ page, context }) => {
  test.skip(process.env.E2E_MODE !== "start", "The service worker runs only in the production build.");
  await page.goto("/sign-in");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // The worker controls pages opened after it is ready.
  await page.reload();

  await context.setOffline(true);
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  const saved = await page.evaluate(async () => {
    const names = await caches.keys();
    const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return requests.flat().map(({ url }) => new URL(url).pathname);
  });
  expect(saved.sort()).toEqual(["/icons/icon-192.png", "/offline.html"]);

  await context.setOffline(false);
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});
