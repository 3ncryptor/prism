import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { startAiService } from "../integration/aiService";
import { expectAccessible, LOOKS } from "./accessibility";
import { signIn } from "./helpers";
import { addApplicants, addOfficer, withDatabase } from "./records";

const JD = "ai/tests/fixtures/jds/form.pdf";
const SCRIPT = `<img src=x onerror="document.title='run'">`;

// One worker, so the AI service starts once.
test.describe.configure({ mode: "default" });

let stopAi: () => Promise<void>;

test.beforeAll(async () => {
  const env = { MONGODB_URI: process.env.MONGODB_URI!, AI_SERVICE_SECRET: process.env.AI_SERVICE_SECRET!, AI_MODE: "off", GEMINI_API_KEY: "" };
  stopAi = (await startAiService(env, Number(process.env.E2E_AI_PORT))).stop;
});
test.afterAll(async () => stopAi?.());

// Other files leave students behind, and these tests count them.
test.beforeEach(() => withDatabase(async (db) => void (await db.collection("resumes").deleteMany({}))));

async function openAsOfficer(page: Page): Promise<void> {
  const officer = await addOfficer();
  await signIn(page, officer.email, officer.password);
  await page.waitForURL("**/admin");
}

/** Adds something to the name, because a second try would be refused for using it again. Returns the whole name. */
async function addCompany(page: Page, start: string): Promise<string> {
  const name = `${start} ${randomUUID()}`;
  await page.goto("/admin/companies?add=");
  await page.getByLabel("Company name").fill(name);
  await page.getByRole("button", { name: "Add company" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  return name;
}

async function uploadJd(page: Page, title: string, file: Parameters<ReturnType<Page["getByLabel"]>["setInputFiles"]>[0] = JD): Promise<void> {
  await page.getByLabel("Job title").fill(title);
  await page.getByLabel("Role").selectOption("AI");
  await page.getByLabel("Job description").setInputFiles(file);
  await page.getByRole("button", { name: "Upload" }).click();
  await page.waitForURL("**/checklist");
}

const row = (page: Page, text: string) => page.getByRole("listitem").filter({ has: page.getByRole("button", { name: text, exact: true }) });
const isSaved = (page: Page, version = 1) => expect(page.getByText(`Draft ${version}, not approved. Saved`)).toBeVisible();

test("an officer adds a company, uploads a JD, edits its checklist and approves it", async ({ page }) => {
  await addApplicants([
    { cgpa: 8, branch: "CSE", batch: 2027 },
    { branch: "Computer Science", batch: 2027 },
    { cgpa: 7.2, branch: "IT", batch: 2027 },
    { cgpa: 9, branch: "ME", batch: 2027 },
  ]);
  await openAsOfficer(page);
  let company = "";

  await test.step("a name and a title are only ever text (ST9)", async () => {
    await page.getByRole("link", { name: "Companies" }).click();
    company = await addCompany(page, SCRIPT);
    await expect(page.getByText("No jobs yet")).toBeVisible();
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByLabel("Job description")).toHaveAccessibleDescription(/Choose a PDF file/);
    await expect(page.getByLabel("Job title")).toHaveAccessibleDescription(/Enter the job's title/);
    await uploadJd(page, SCRIPT);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${company} / ${SCRIPT}`);
    await expect(page).toHaveTitle(/^Criteria/);
  });

  await test.step("the draft appears by itself, with who can apply", async () => {
    await expect(page.getByRole("heading", { name: "Requirements 7" })).toBeVisible({ timeout: 40_000 });
    await expect(page.getByText("2 of 4 with a resume can apply")).toBeVisible();
    await expect(page.getByText("1 student is kept")).toBeVisible();
  });

  await test.step("softer rules let more in, before anything is saved", async () => {
    await page.getByRole("button", { name: "7.0", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "CGPA at least" })).toHaveValue("7.0");
    await expect(page.getByText("3 of 4 with a resume can apply")).toBeVisible();
    await page.getByRole("button", { name: "ME", exact: true }).click();
    await expect(page.getByText("4 of 4 with a resume can apply")).toBeVisible();
    await page.getByRole("textbox", { name: "CGPA at least" }).fill("80");
    await expect(page.getByRole("textbox", { name: "CGPA at least" })).toHaveAccessibleDescription(/from 0 to 10. The rule is still 7.0/);
    await page.getByRole("textbox", { name: "CGPA at least" }).fill("7");
  });

  await test.step("reorder by keyboard, and the focus stays on the row", async () => {
    const down = page.getByRole("button", { name: "Move down: SQL" });
    await down.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Move up: SQL" })).toBeFocused();
    await expect(page.getByText("SQL is now 4 of 4 in Also needed.")).toBeAttached();
    await page.getByLabel("How much it matters: SQL").selectOption("CORE");
    await expect(page.getByLabel("How much it matters: SQL")).toBeFocused();
  });

  await test.step("add, change and remove a requirement", async () => {
    await page.getByRole("button", { name: "Add requirement" }).click();
    await expect(page.getByLabel("Requirement", { exact: true })).toBeFocused();
    await expect(page.getByText("One requirement has no text yet.")).toBeVisible();
    await page.getByRole("combobox", { name: "Skills" }).fill("telepathy");
    await page.keyboard.press("Enter");
    await expect(page.getByText('Prism has no skill called "telepathy"')).toBeVisible();
    await page.getByRole("combobox", { name: "Skills" }).fill("kubernetes");
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Requirement", { exact: true })).toHaveValue("Kubernetes");
    await page.getByRole("combobox", { name: "Also accept" }).fill("Docker");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "Git", exact: true }).click();
    await page.getByRole("button", { name: "Remove requirement" }).click();
    await isSaved(page);
  });

  await test.step("the saved list is the one on the screen, and can be approved", async () => {
    await page.reload();
    await expect(page.getByLabel("How much it matters: SQL")).toHaveValue("CORE");
    await expect(row(page, "Kubernetes")).toBeVisible();
    await expect(page.getByRole("button", { name: "Git", exact: true })).toHaveCount(0);
    await expect(page.getByText("4 of 4 with a resume can apply")).toBeVisible();
    await page.getByRole("button", { name: "Approve criteria" }).click();
    await expect(page.getByText("Version 1, approved")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add requirement" })).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "CGPA at least" })).toBeDisabled();
  });

  await test.step("editing after approval starts draft 2", async () => {
    await page.getByRole("button", { name: "Edit criteria" }).click();
    await page.getByLabel("How much it matters: Kubernetes").selectOption("NICE");
    await isSaved(page, 2);
    await page.getByRole("link", { name: company }).click();
    await expect(page.getByText("Ready to review")).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel("How much it matters: Kubernetes")).toHaveValue("NICE");
  });
});

test("the second of two officers chooses whose checklist to keep", async ({ page, browser, baseURL }) => {
  await openAsOfficer(page);
  await addCompany(page, "Two Officers");
  await uploadJd(page, "Shared job");
  await isSaved(page);
  const other = await (await browser.newContext({ baseURL })).newPage();
  await openAsOfficer(other);
  await other.goto(page.url());

  await page.getByLabel("How much it matters: SQL").selectOption("NICE");
  await isSaved(page);
  await other.getByLabel("How much it matters: Git").selectOption("NICE");
  await expect(other.getByText("Someone else on the team changed these criteria")).toBeVisible();
  await expect(other.getByRole("button", { name: "Approve criteria" })).toBeDisabled();
  await other.getByRole("button", { name: "Load their version" }).click();
  await expect(other.getByLabel("How much it matters: SQL")).toHaveValue("NICE");
  await expect(other.getByLabel("How much it matters: Git")).toHaveValue("MUST");

  await other.getByLabel("How much it matters: SQL").selectOption("CORE");
  await isSaved(other);
  await page.getByLabel("How much it matters: Git").selectOption("CORE");
  await page.getByRole("button", { name: "Keep mine" }).click();
  await isSaved(page);
  await other.reload();
  await expect(other.getByLabel("How much it matters: Git")).toHaveValue("CORE");
  await expect(other.getByLabel("How much it matters: SQL")).toHaveValue("NICE");
  await other.context().close();
});

test("a change made just before leaving the page is kept", async ({ page }) => {
  await openAsOfficer(page);
  await addCompany(page, "In A Hurry");
  await uploadJd(page, "Quick job");
  await isSaved(page);
  const url = page.url();
  await page.getByLabel("How much it matters: SQL").selectOption("NICE");
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === "PUT"),
    page.getByRole("link", { name: "Students" }).click(),
  ]);
  await page.goto(url);
  await expect(page.getByLabel("How much it matters: SQL")).toHaveValue("NICE");
});

for (const look of LOOKS) {
  test(`officer pages meet WCAG 2.2 AA and fit, ${look.colorScheme}, ${look.viewport.width} px`, async ({ browser, baseURL }) => {
    await addApplicants([
      { cgpa: 8, branch: "CSE", batch: 2027 },
      { cgpa: 9, branch: "ME", batch: 2028 },
    ]);
    const context = await browser.newContext({ baseURL, ...look });
    const page = await context.newPage();
    await openAsOfficer(page);
    await addCompany(page, "Every Look");
    await expectAccessible(page, "a company without jobs");
    const company = page.url();

    await uploadJd(page, "Broken file", { name: "jd.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 nothing") });
    await expect(page.getByText("You can also write the criteria yourself")).toBeVisible();
    await expectAccessible(page, "a checklist without a draft");

    await page.goto(`${company}?upload=`);
    await uploadJd(page, "AI Engineer Intern");
    await expect(page.getByText("2 with a resume can apply")).toBeVisible();
    await page.getByRole("button", { name: "Python or Java or Go any one of" }).click();
    await expectAccessible(page, "a checklist with an open requirement");
    await page.getByRole("button", { name: "Approve criteria" }).click();
    await expect(page.getByText("Version 1, approved")).toBeVisible();
    await expectAccessible(page, "an approved checklist");

    for (const path of [
      company,
      `${company}?upload=`,
      "/admin/companies",
      "/admin/companies?add=",
      "/admin/companies/none",
      "/admin/jobs/none/checklist",
      "/account",
    ]) {
      await page.goto(path);
      await expectAccessible(page, path);
    }
    await context.close();
  });
}
