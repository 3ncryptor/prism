import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { startAiService } from "../integration/aiService";
import { expectAccessible, LOOKS } from "./accessibility";
import { latestEmailLink, signIn } from "./helpers";
import { addOfficer } from "./records";

// One worker, so the AI service starts once.
test.describe.configure({ mode: "default" });

let stopAi: () => Promise<void>;

test.beforeAll(async () => {
  const env = { MONGODB_URI: process.env.MONGODB_URI!, AI_SERVICE_SECRET: process.env.AI_SERVICE_SECRET!, AI_MODE: "off", GEMINI_API_KEY: "" };
  stopAi = (await startAiService(env, Number(process.env.E2E_AI_PORT))).stop;
});
test.afterAll(async () => stopAi?.());

async function openAsOfficer(page: Page): Promise<void> {
  const officer = await addOfficer();
  await signIn(page, officer.email, officer.password);
  await page.waitForURL("**/admin");
}

test("an officer adds a skill, another way to write one, and removes the skill", async ({ page }) => {
  await openAsOfficer(page);
  await page.getByRole("link", { name: "Settings" }).click();

  await test.step("a name that is taken is refused beside its field", async () => {
    await page.getByRole("link", { name: "Add a skill" }).click();
    await page.getByLabel("Skill", { exact: true }).fill("K8s");
    await page.getByRole("button", { name: "Add skill" }).click();
    await expect(page.getByLabel("Skill", { exact: true })).toHaveAccessibleDescription(/Kubernetes is already on the list/);
  });

  await test.step("add", async () => {
    await page.getByLabel("Skill", { exact: true }).fill("Zigbee Mesh");
    await page.getByLabel("Also written as").fill("zigbee net, zb mesh");
    await page.getByRole("button", { name: "Add skill" }).click();
    await expect(page.getByRole("row", { name: /Zigbee Mesh/ })).toContainText("zigbee net, zb mesh");
  });

  await test.step("find a shipped skill by another name and add one", async () => {
    await page.getByRole("searchbox").fill("k8s");
    await page.getByRole("link", { name: "Kubernetes" }).click();
    await page.getByLabel("More ways to write it").fill("kube farm");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("searchbox").fill("kube farm");
    await expect(page.getByRole("row", { name: /Kubernetes/ })).toBeVisible();
    await page.getByRole("searchbox").fill("nothing like this");
    await expect(page.getByText("No skill matches")).toBeVisible();
    await page.getByRole("button", { name: "Clear search" }).click();
  });

  await test.step("remove", async () => {
    await page.getByRole("link", { name: "Zigbee Mesh" }).click();
    await page.getByRole("button", { name: "Remove skill" }).click();
    await expect(page.getByRole("searchbox")).toBeVisible();
    await expect(page.getByRole("link", { name: "Zigbee Mesh" })).toHaveCount(0);
  });
});

test("an invited officer chooses a password and signs in", async ({ page, browser, baseURL }) => {
  const email = `${randomUUID()}@college.example`;
  await openAsOfficer(page);
  await page.goto("/admin/settings/officers");
  await page.getByLabel("Invite an officer").fill(email);
  await page.getByRole("button", { name: "Invite officer" }).click();
  await expect(page.getByText(`Invitation sent to ${email}`)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: email })).toContainText("Invited");

  const context = await browser.newContext({ baseURL });
  const guest = await context.newPage();
  await guest.goto(await latestEmailLink("join"));
  await guest.getByLabel("Full name").fill("Meera Iyer");
  await guest.getByLabel("Password", { exact: true }).fill("a-long-password");
  await guest.getByRole("button", { name: "Create account" }).click();
  await expect(guest.getByRole("heading", { name: "Your account is ready" })).toBeVisible();
  await signIn(guest, email, "a-long-password");
  await guest.waitForURL("**/admin");
  await context.close();
});

for (const look of LOOKS) {
  test(`settings meet WCAG 2.2 AA and fit, ${look.colorScheme}, ${look.viewport.width} px`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...look });
    const page = await context.newPage();
    await openAsOfficer(page);
    for (const path of ["", "?add=", "?edit=kubernetes", "?edit=none", "/roles", "/scoring", "/officers"]) {
      await page.goto(`/admin/settings${path}`);
      if (path === "/scoring") await expect(page.getByText("Scoring changes only through a tested release")).toBeVisible();
      await expectAccessible(page, path);
    }
    await context.close();
  });
}
