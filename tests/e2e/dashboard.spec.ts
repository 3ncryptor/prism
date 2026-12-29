import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { MADE } from "../helpers/madeSeason";
import { addSeason } from "../integration/insights/seasonDocs";
import { expectAccessible, LOOKS } from "./accessibility";
import { signIn } from "./helpers";
import { addOfficer, withDatabase } from "./records";

// One worker, so the two seasons are added once.
test.describe.configure({ mode: "default" });

test.beforeAll(() =>
  withDatabase(async (db) => {
    // A failed test starts a new worker, which comes here again.
    if (await db.collection("shortlists").findOne({})) return;
    await addSeason(db, MADE[2027]);
    await addSeason(db, MADE[2028]);
    // The made-up seasons have no packages. These give the chart its shape.
    const accepted = await db.collection("shortlists").find({ stage: "ACCEPTED" }).toArray();
    await Promise.all(accepted.map(({ _id }, index) => db.collection("shortlists").updateOne({ _id }, { $set: { lakhs: 4 + ((index * 7) % 19) } })));
  }),
);

async function openAsOfficer(page: Page): Promise<void> {
  const officer = await addOfficer();
  await signIn(page, officer.email, officer.password);
  await page.waitForURL("**/admin");
}

const kpi = (page: Page, name: string) => page.locator("dl > div").filter({ hasText: name }).locator("dd > span").first();

test("Today and the Dashboard show the same numbers, and a number opens its students", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openAsOfficer(page);
  const names = ["Placed", "Never shortlisted", "Offers per 10 sent"];
  const onToday = await Promise.all(names.map((name) => kpi(page, name).innerText()));

  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await page.waitForURL("**/admin/insights");
  const onDashboard = await Promise.all(names.map((name) => kpi(page, name).innerText()));
  expect(onDashboard).toEqual(onToday);

  await test.step("students behind a bar", async () => {
    await page.getByRole("button", { name: /^Not placed/ }).click();
    const panel = page.getByRole("dialog", { name: /^Not placed, \d+ students$/ });
    await panel.getByRole("button", { name: "What sets them apart?" }).click();
    await expect(panel.getByRole("heading", { name: "What sets them apart" })).toBeVisible();
    await panel.getByRole("button", { name: /^Copy \d+ emails$/ }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("@");
    await expectAccessible(page, "dashboard panel");
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  });

  await test.step("the filter goes along to the next page", async () => {
    await page.getByRole("button", { name: "Filters" }).click();
    await page.getByLabel("Branch").selectOption("CSE");
    await page.waitForURL(/branch=CSE/);
    await page.getByRole("link", { name: "Skills", exact: true }).click();
    await page.waitForURL(/insights\/skills\?.*branch=CSE/);
    await page.getByRole("link", { name: "Clear" }).click();
    await page.waitForURL((url) => !url.search.includes("branch"));
  });
});

test("Explore builds a table, opens a number, keeps the view and exports it", async ({ page }) => {
  await openAsOfficer(page);
  await page.goto("/admin/insights/explore");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Students: placed, by branch and CGPA");
  await page.getByLabel("Columns").selectOption("");
  await page.waitForURL(/measure=STUDENTS/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Students: placed, by branch");

  await page.getByRole("button", { name: /, Computer Science \(CSE\)$/ }).click();
  await expect(page.getByRole("dialog", { name: /^Computer Science \(CSE\), \d+ students?$/ })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Save this view" }).click();
  await page.getByLabel("Name of the view").fill("Placed by branch");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("link", { name: "Placed by branch" })).toBeVisible();

  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export CSV" }).click()]);
  expect(await readFile(await file.path(), "utf8")).toMatch(/Branch,All,"All, of"/);

  await page.getByRole("button", { name: "Remove the view Placed by branch" }).click();
  await expect(page.getByRole("link", { name: "Placed by branch" })).toHaveCount(0);
});

for (const look of LOOKS) {
  test(`the dashboard meets WCAG 2.2 AA and fits, ${look.colorScheme}, ${look.viewport.width} px`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...look });
    const page = await context.newPage();
    await openAsOfficer(page);
    for (const path of [
      "",
      "?as=table",
      "?branch=CSE",
      "?season=2027",
      "/left-behind",
      "/skills",
      "/outcomes",
      "/explore",
      "/explore?measure=ENTRIES&show=OFFER&rows=COMPANY",
    ]) {
      await page.goto(`/admin/insights${path}`);
      await expectAccessible(page, `dashboard ${path}`);
      if (process.env.E2E_PICTURES) {
        const name = `full-dashboard${path.replace(/[^a-z0-9]+/gi, "-")}-${look.viewport.width}-${look.colorScheme}.png`;
        await page.screenshot({ path: `${process.env.E2E_PICTURES}/${name}`, fullPage: true });
      }
    }
    await context.close();
  });
}
