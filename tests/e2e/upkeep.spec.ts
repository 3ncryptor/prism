import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { startAiService } from "../integration/aiService";
import { expectAccessible, LOOKS } from "./accessibility";
import { latestEmailLink, signIn } from "./helpers";
import { addClass, addOfficer, addReadyResume, addStudent, withDatabase } from "./records";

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
  await page.goto("/admin/settings/team");
  await page.getByLabel("Invite someone to the placement team").fill(email);
  await page.getByRole("button", { name: "Send invitation" }).click();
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

test("an officer finds students, keeps the view in the address, copies emails and exports", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const group = `Class ${randomUUID().slice(0, 8)}`;
  await addClass(group, 60);
  const asha = await addStudent({ name: `${group} Asha` });
  const resumeId = await addReadyResume(asha.id);
  await withDatabase((db) => db.collection<{ _id: string }>("resumes").updateOne({ _id: resumeId }, { $set: { suggestedRoles: ["SDE", "AI"] } }));
  await openAsOfficer(page);
  await page.getByRole("link", { name: "Students" }).click();

  await test.step("search and page through", async () => {
    await page.getByRole("searchbox").fill(group);
    await page.waitForURL(/q=Class/);
    await expect(page.getByText("50 of 61")).toBeVisible();
    await page.getByRole("button", { name: "Show more" }).click();
    await expect(page.getByText("61 of 61")).toBeVisible();
    await expect(page.getByRole("row", { name: `${group} Asha` })).toContainText("SDE, AI suggested");
  });

  await test.step("the dots filter by placement, and a second press shows everyone", async () => {
    await expect(page.getByRole("heading", { name: "61 students found, 0 placed" })).toBeVisible();
    await page.getByRole("link", { name: "0 Placed", exact: true }).click();
    await expect(page.getByText("No students match")).toBeVisible();
    await page.getByRole("link", { name: "0 Placed", exact: true }).click();
    await expect(page.getByText("50 of 61")).toBeVisible();
    await page.getByRole("button", { name: "Show more" }).click();
    await expect(page.getByText("61 of 61")).toBeVisible();
  });

  await test.step("copy the emails of the ticked students", async () => {
    await page.getByLabel(`Select ${group} 000`).check();
    await page.getByLabel(`Select ${group} Asha`).check();
    await page.getByRole("button", { name: "Copy emails" }).click();
    await expect(page.getByText("Emails of 2 students copied")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^\S+@college\.example, \S+@college\.example$/);
  });

  await test.step("filters are in the address and survive a reload", async () => {
    await page.getByRole("button", { name: "More filters" }).click();
    await page.getByLabel("Role").selectOption("AI");
    await expect(page.getByText("1 of 1")).toBeVisible();
    await expect(page).toHaveURL(/role=AI/);
    await page.reload();
    await expect(page.getByText("1 of 1")).toBeVisible();
    await expect(page.getByLabel("Role")).toHaveValue("AI");
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export CSV" }).click()]);
    expect(file.suggestedFilename()).toBe("students.csv");
    await page.getByLabel("Branch").selectOption("ME");
    await expect(page.getByText("No students match")).toBeVisible();
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(page).toHaveURL(/students$/);
    await expect(page.getByRole("searchbox")).toHaveValue("");
  });
});

for (const look of LOOKS) {
  test(`the students page meets WCAG 2.2 AA and fits, ${look.colorScheme}, ${look.viewport.width} px`, async ({ browser, baseURL }) => {
    const student = await addStudent({
      name: "Venkatanarasimharajuvaripeta Subrahmanyam Lakshminarayanan",
      facts: { cgpa: { value: 8.25, source: "STUDENT" } },
    });
    await addReadyResume(student.id);
    const context = await browser.newContext({ baseURL, ...look });
    const page = await context.newPage();
    await openAsOfficer(page);
    for (const path of ["", "?q=Venkata&minCgpa=8", "?q=nobody+has+this+name"]) {
      await page.goto(`/admin/students${path}`);
      await expectAccessible(page, path);
    }
    await page.goto("/admin/students");
    await page.getByRole("checkbox").first().check();
    // Not behind the menu at the bottom of a phone.
    await page.getByRole("button", { name: "Copy emails" }).click({ trial: true });
    await expectAccessible(page, "with a selection");
    await context.close();
  });

  test(`settings meet WCAG 2.2 AA and fit, ${look.colorScheme}, ${look.viewport.width} px`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...look });
    const page = await context.newPage();
    await openAsOfficer(page);
    for (const path of ["", "?add=", "?edit=kubernetes", "?edit=none", "/roles", "/ai", "/ai?task=grade", "/scoring", "/team"]) {
      await page.goto(`/admin/settings${path}`);
      if (path === "/scoring") await expect(page.getByText("They change only with a tested release")).toBeVisible();
      await expectAccessible(page, path);
    }
    await page.goto("/admin/quality");
    await expect(page.getByRole("heading", { name: "What waits" })).toBeVisible();
    await expectAccessible(page, "quality");
    await context.close();
  });
}
