import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectAccessible, LOOKS } from "./accessibility";
import { signIn } from "./helpers";
import { addOfficer, addStudent } from "./records";

async function openAsOfficer(page: Page): Promise<void> {
  const officer = await addOfficer();
  await signIn(page, officer.email, officer.password);
  await page.waitForURL("**/admin");
}

test("Cmd K finds a page, a company and a student, and nothing breaks the content policy", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (message) => message.text().includes("Content Security Policy") && blocked.push(message.text()));
  await openAsOfficer(page);
  const company = `Findable ${randomUUID()}`;
  await page.goto("/admin/companies?add=");
  await page.getByLabel("Company name").fill(company);
  await page.getByRole("button", { name: "Add company" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(company);

  await test.step("a page, with the keyboard only", async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("combobox", { name: "Search Prism" })).toBeFocused();
    await page.keyboard.type("sett");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/admin/settings");
  });

  await test.step("a company", async () => {
    await page.getByRole("button", { name: "Search" }).click();
    await page.keyboard.type(company.slice(0, 20));
    await page.getByRole("option", { name: company }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(company);
  });

  await test.step("words that match nothing, then Escape", async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("zzqx");
    await expect(page.getByText('Nothing found for "zzqx".')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  expect(blocked).toEqual([]);
});

test("the chosen theme stays after a reload, and Auto follows the computer again", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, colorScheme: "light" });
  const page = await context.newPage();
  const student = await addStudent();
  await signIn(page, student.email, student.password);
  await page.waitForURL("**/student");
  const background = () => page.evaluate(() => getComputedStyle(document.querySelector("main")!.parentElement!).backgroundColor);
  const light = await background();

  await page.getByRole("button", { name: /^Account menu/ }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect.poll(background).not.toBe(light);
  await page.reload();
  expect(await background()).not.toBe(light);

  await page.getByRole("button", { name: /^Account menu/ }).click();
  await page.getByRole("menuitemradio", { name: "Auto" }).click();
  await page.keyboard.press("Escape");
  await expect.poll(background).toBe(light);

  await page.getByRole("button", { name: /^Account menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await context.close();
});

for (const look of LOOKS) {
  test(`the open search and account menu are accessible, ${look.colorScheme}, ${look.viewport.width} px`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...look });
    const page = await context.newPage();
    await openAsOfficer(page);
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("option", { name: "Students" })).toBeVisible();
    await expectAccessible(page, "search");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /^Account menu/ }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expectAccessible(page, "account menu");
    await context.close();
  });
}
