import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { startAiService } from "../integration/aiService";
import { addMadeUpRun, onlyListed, type MadeUpStudent } from "../integration/officer/results";
import { expectAccessible, LOOKS } from "./accessibility";
import { signIn } from "./helpers";
import { addOfficer, addStudent, withDatabase } from "./records";

const FOLDER = "ai/evals/data/made/e4";
const LONG_NAME = "Venkatanarasimharajuvaripeta Subrahmanyam-Krishnamoorthy the Third";
const STUDENTS: MadeUpStudent[] = [
  { name: "Asha Rao", group: "STRONG" },
  { name: LONG_NAME, group: "STRONG", result: { confidence: 90 } },
  { name: "Dev Malhotra", group: "STRONG" },
  { name: "Sara Khan", group: "PARTIAL", result: { confidence: 20 } },
  { name: "Kabir Sethi", group: "NEEDS_LOOK", result: { notes: ["HIDDEN_TEXT"], otherwise: "STRONG" } },
  { name: "Meera Joshi", group: "NEEDS_LOOK", result: { rules: [{ rule: "MIN_CGPA", result: "UNKNOWN", blocking: true }] } },
  { name: "Om Das", group: "NOT_ELIGIBLE" },
];

test.describe.configure({ mode: "default" });

const addRun = (students = STUDENTS, fields = {}) => withDatabase((db) => addMadeUpRun(db, students, fields));

const startAi = () => {
  const env = { MONGODB_URI: process.env.MONGODB_URI!, AI_SERVICE_SECRET: process.env.AI_SERVICE_SECRET!, AI_MODE: "off", GEMINI_API_KEY: "" };
  return startAiService(env, Number(process.env.E2E_AI_PORT));
};

async function openAsOfficer(page: Page): Promise<void> {
  const officer = await addOfficer();
  await signIn(page, officer.email, officer.password);
  await page.waitForURL("**/admin");
}

const student = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, level: 2 });

test("an officer matches a student and gets from a mark to the page of the resume in two clicks", async ({ page, context }) => {
  test.slow();
  // Other files leave made-up resumes behind without all their records, and a run over them stops.
  await withDatabase(async (db) => void (await db.collection("resumes").deleteMany({})));
  const ai = await startAi();
  try {
    const { email, password } = await addStudent({ name: "Zoya Ali" });
    await signIn(page, email, password);
    await page.waitForURL("**/student");
    const file = { name: "resume.pdf", mimeType: "application/pdf", buffer: await readFile(`${FOLDER}/resume-05-long.pdf`) };
    const uploaded = await page.request.post("/api/resumes", { headers: { Origin: new URL(page.url()).origin }, multipart: { file, role: "SDE" } });
    expect(uploaded.ok(), await uploaded.text()).toBe(true);
    const { data } = (await uploaded.json()) as { data: { resume: { id: string } } };
    const resumeId = data.resume.id;
    await expect.poll(() => withDatabase(async (db) => (await db.collection("resumes").findOne({ _id: resumeId as never }))?.isPublished)).toBe(true);
    // The skills this resume shows, as the checklist, so that there is something to trace.
    const { jobId } = await withDatabase(async (db) => {
      const made = await addMadeUpRun(db, []);
      await db.collection("runs").deleteOne({ _id: made.runId as never });
      const found = await db
        .collection("proofItems")
        .find({ resumeId, "skills.0": { $exists: true } })
        .toArray();
      const names = [...new Set(found.flatMap(({ skills }) => skills.map(({ name }: { name: string }) => name)))].slice(0, 4);
      const items = names.map((name, n) => ({
        id: `i${n}`,
        kind: "MUST",
        core: false,
        text: name,
        skills: [name],
        anyOf: false,
        acceptEquivalents: [],
        check: "NAMED_SKILL",
        jdQuote: null,
      }));
      await db.collection("checklists").updateOne({ jobId: made.jobId }, { $set: { items, rules: [] } });
      return made;
    });

    await context.clearCookies();
    await openAsOfficer(page);
    await page.goto(`/admin/jobs/${jobId}/results`);
    await page.getByRole("button", { name: "Match students" }).click();
    await expect(page.getByText("AI was not used in this run.")).toBeVisible({ timeout: 60_000 });

    await student(page, "Zoya Ali").click();
    await expect(heading(page, "Zoya Ali")).toBeFocused();
    // The resume itself stands beside the marks, with the line marked on it.
    const resume = page.getByRole("region", { name: "Resume of Zoya Ali" });
    await expect(resume.getByRole("img", { name: "Page 1 of 2" })).toBeVisible();
    const quotes = page.getByRole("article").getByRole("button", { name: /^"/ });
    await quotes.last().click();
    await expect(quotes.last()).toHaveAttribute("aria-pressed", "true");
    await expect(resume.locator("[data-line]").first()).toBeInViewport();
    const folder = process.env.E2E_PICTURES;
    if (folder) await page.screenshot({ path: `${folder}/resume-beside.png`, animations: "disabled" });
    // On a phone one of the two is in front, and pressing a line brings the resume forward.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Why", exact: true }).click();
    await quotes.last().click();
    await expect(resume.locator("[data-line]").first()).toBeInViewport();
    if (folder) await page.screenshot({ path: `${folder}/resume-beside-phone.png`, animations: "disabled" });
    await page.getByRole("button", { name: "Why", exact: true }).click();
    await expect(heading(page, "Zoya Ali")).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });

    const source = page
      .getByRole("article")
      .getByRole("link", { name: /Opens the PDF in a new tab/ })
      .first();
    await expect(source).toHaveAttribute("href", /\/api\/admin\/resumes\/.+\/file#page=[12]$/);
    const response = await page.request.get((await source.getAttribute("href"))!);
    expect(response.headers()["content-type"]).toBe("application/pdf");
    const [pdf] = await Promise.all([context.waitForEvent("page"), source.click()]);
    await pdf.close();
  } finally {
    await ai.stop();
  }
});

test("an officer works through the groups with the keyboard and fills the shortlist", async ({ page }) => {
  const { jobId } = await addRun();
  await openAsOfficer(page);
  await page.goto(`/admin/jobs/${jobId}/results`);
  await expect(page).toHaveURL(/group=STRONG$/);

  // The page may still be starting when the first key goes down.
  await expect(async () => {
    await page.keyboard.press("k");
    await expect(student(page, "Asha Rao")).toBeFocused({ timeout: 500 });
  }).toPass();
  await page.keyboard.press("j");
  await expect(student(page, LONG_NAME)).toBeFocused();
  await page.keyboard.press("s");
  await expect(page.getByRole("link", { name: "Shortlist 1" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(heading(page, LONG_NAME)).toBeFocused();
  await expect(page.getByText("Strong, 89 of 100, position 2")).toBeVisible();
  await page.keyboard.press("j");
  await expect(heading(page, "Dev Malhotra")).toBeFocused();
  await expect(page.getByText('Ask: "Where have you used Docker?"')).toBeVisible();
  // Back leads to the list, not to the student before.
  await page.goBack();
  await expect(page.getByLabel("Search names in Strong")).toBeVisible();

  await page.keyboard.press("/");
  await page.keyboard.type("asha");
  await expect(student(page, "Dev Malhotra")).toBeHidden();
  await expect(student(page, "Asha Rao")).toBeVisible();
  await page.getByLabel("Search names in Strong").fill("");
  // The button in the row does the same as S.
  await page.getByRole("button", { name: "Shortlist Asha Rao" }).click();
  await expect(page.getByRole("link", { name: "Shortlist 2" })).toBeVisible();
  await page.getByRole("button", { name: "Shortlist Asha Rao" }).click();
  await expect(page.getByRole("link", { name: "Shortlist 1" })).toBeVisible();
  await page.getByLabel("Compare Asha Rao").check();
  await page.getByLabel("Compare Dev Malhotra").check();
  await page.keyboard.press("c");
  await expect(heading(page, "Compare 2 students")).toBeFocused();
  await expect(page.getByRole("rowheader", { name: "React core, same" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Outside Strong and Good, S asks why first.
  await page.getByRole("link", { name: "Partial 1" }).click();
  await student(page, "Sara Khan").focus();
  await page.keyboard.press("s");
  const reason = page.getByLabel("Why do you add this student?");
  await expect(reason).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Say in one line why you add this student.")).toBeVisible();
  await reason.fill("Strong SQL");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Remove from shortlist" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Shortlist 2" })).toBeVisible();

  await page.goto(`/admin/jobs/${jobId}/results?group=NEEDS_LOOK`);
  await expect(page.getByText("1 of 2")).toBeVisible();
  await expect(page.getByText("This PDF has text that people can't see")).toBeVisible();
  await page.getByRole("button", { name: "Next student" }).click();
  await expect(page.getByText("CGPA is not known. This job asks for a CGPA of 8 or more.")).toBeVisible();

  await page.goto(`/admin/jobs/${jobId}/results?group=STRONG`);
  await page.getByRole("button", { name: "Turn off these keys" }).click();
  await page.keyboard.press("/");
  await expect(page.getByLabel("Search names in Strong")).not.toBeFocused();
});

test("tuning shows who comes in, and using it moves them", async ({ page }) => {
  test.slow();
  const ai = await startAi();
  try {
    const { jobId } = await addRun(
      [
        { name: "Asha Rao", group: "STRONG" },
        { name: "Bela Nair", group: "PARTIAL", result: onlyListed("bela") },
      ],
      { groups: {} },
    );
    await openAsOfficer(page);
    await page.goto(`/admin/jobs/${jobId}/results`);
    await page.getByRole("button", { name: "Tune" }).click();
    const panel = page.getByRole("region", { name: "Tune the ranking" });
    await expect(panel.getByRole("button", { name: "Balanced" })).toHaveAttribute("aria-pressed", "true");
    await expect(panel.getByText("No change")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Use for this job" })).toBeDisabled();

    await panel.getByRole("button", { name: "Wide net" }).click();
    await expect(panel.getByText("1 comes in")).toBeVisible();
    await expect(panel.getByText("Comes in: Bela Nair")).toBeVisible();
    await expect(page.getByRole("link", { name: "Good 1" })).toBeVisible();
    // The keyboard moves a slider too, and the preset is let go.
    await panel.getByRole("slider", { name: "Good starts at" }).press("ArrowRight");
    await expect(panel.getByRole("slider", { name: "Good starts at" })).toHaveAttribute("aria-valuetext", "46");
    await expect(panel.getByRole("button", { name: "Wide net" })).toHaveAttribute("aria-pressed", "false");
    await expectAccessible(page, "results-tuning");
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAccessible(page, "results-tuning-phone");
    await page.setViewportSize({ width: 1280, height: 720 });

    await panel.getByRole("button", { name: "Use for this job" }).click();
    await expect(panel.getByText("No change")).toBeVisible();
    await panel.getByRole("button", { name: "Close tuning" }).click();
    await page.getByRole("link", { name: "Good 1" }).click();
    await expect(student(page, "Bela Nair")).toBeVisible();
  } finally {
    await ai.stop();
  }
});

test("Today says what waits, and each line leads to it", async ({ page }) => {
  await addRun([
    { name: "Asha Rao", group: "STRONG" },
    { name: "Kabir Sethi", group: "NEEDS_LOOK", result: { notes: ["HIDDEN_TEXT"], otherwise: "STRONG" } },
  ]);
  await openAsOfficer(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/needs? you$/);
  await expect(page.getByRole("term").filter({ hasText: "Offers per 10 sent" })).toBeVisible();
  await expectAccessible(page, "today");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessible(page, "today on a phone");
  await page.getByRole("link", { name: "Settle: Settle 1 student, Acme, AI Engineer Intern" }).first().click();
  await expect(heading(page, "Kabir Sethi")).toBeVisible();
});

test("a dot opens its group, and a full season fits", async ({ page }) => {
  const groups = ["STRONG", "GOOD", "PARTIAL", "FEW", "NEEDS_LOOK", "NOT_ELIGIBLE", "NOT_ELIGIBLE", "NOT_ELIGIBLE"] as const;
  const { jobId } = await addRun(Array.from({ length: 160 }, (_, n) => ({ name: `Student ${n}`, group: groups[n % groups.length] })));
  await openAsOfficer(page);
  await page.goto(`/admin/jobs/${jobId}/results`);
  const dots = page.getByRole("navigation", { name: "Groups" }).locator("circle");
  await expect(dots).toHaveCount(160);
  if (process.env.E2E_PICTURES) await page.screenshot({ path: `${process.env.E2E_PICTURES}/many.png` });
  await dots.nth(21).click();
  await expect(page).toHaveURL(/group=GOOD$/);
  await expect(page.getByRole("link", { name: "Good 20" })).toHaveAttribute("aria-current", "true");
});

test("results that change do not move the list until the officer asks", async ({ page }) => {
  await page.clock.install();
  const { jobId, runId, ids } = await addRun(STUDENTS.slice(0, 2), { status: "RUNNING", finishedAt: new Date() });
  await withDatabase(async (db) => {
    const now = new Date();
    await db.collection("jobQueue").insertOne({
      _id: randomUUID() as never,
      key: `run.match:${runId}`,
      type: "run.match",
      state: "WAITING",
      stage: "RANKING",
      waitReason: null,
      leaseUntil: null,
      runAfter: new Date(Date.now() + 3600_000),
      createdAt: now,
      updatedAt: now,
      payload: {},
      progress: {},
      attempts: 1,
      claim: 1,
      error: null,
      restartAskedAt: null,
      finishedAt: null,
      slot: 1,
      studentId: null,
    });
  });
  await openAsOfficer(page);
  await page.goto(`/admin/jobs/${jobId}/results`);
  await expect(page.getByText("Matching students", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tune" })).toHaveCount(0);

  await withDatabase(async (db) => {
    await db.collection("runResults").updateOne({ runId, studentId: ids[0] }, { $set: { group: "GOOD" } });
    await db.collection("runs").updateOne({ _id: runId as never }, { $set: { status: "DONE", warnings: ["MARKS_CHANGED"] } });
  });
  await page.clock.runFor(11_000);
  await expect(page.getByText("The results changed.")).toBeVisible();
  await expect(student(page, "Asha Rao")).toBeVisible();
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(student(page, "Asha Rao")).toBeHidden();
  await expect(page.getByText("The marks of this run differ from the last runs")).toBeVisible();

  await page.getByRole("link", { name: "Share", exact: true }).click();
  await expect(page.getByText("They never see a score, a position")).toBeVisible();
  await page.getByRole("button", { name: "Publish to students" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText("Students can't see these results.")).toBeVisible();
  await page.getByRole("button", { name: "Publish to students" }).click();
  for (let second = 0; second < 6; second += 1) await page.clock.runFor(1_000);
  await expect(page.getByText("Students can see their own result")).toBeVisible();
  await page.getByRole("button", { name: "Hide from students" }).click();
  await expect(page.getByText("Students can't see these results.")).toBeVisible();
});

test("an officer writes a note and exports the list as it is on the screen", async ({ page }) => {
  const { jobId, ids } = await addRun([{ name: "=1+1", group: "STRONG", user: { availableForPlacement: false } }]);
  await openAsOfficer(page);
  await page.goto(`/admin/jobs/${jobId}/shortlist`);
  await page.getByRole("link", { name: "Look at Strong, 1" }).click();
  await student(page, "=1+1").click();
  await page.getByRole("button", { name: "Add to shortlist" }).click();
  await page.getByRole("link", { name: "Shortlist 1" }).click();
  await expect(page.getByText("Not available for placement any more")).toBeVisible();

  await page.getByLabel("Note about =1+1").fill("Call first");
  await page.getByLabel("Note about =1+1").press("Enter");
  await expect(page.getByText("Saved")).toBeVisible();
  await page.getByRole("link", { name: "Share the list" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export and mark as sent" }).click()]);
  await expect(page.getByText("Marked as sent just now")).toBeVisible();
  await expect(page.getByRole("link", { name: "Shortlist 1 done" })).toBeVisible();
  expect(download.suggestedFilename()).toBe("acme-ai-engineer-intern-shortlist.csv");
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toContain(`'=1+1,${ids[0]}@college.example,Strong,1 of 1,Medium,Call first,`);

  const [printed] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "Print" }).click()]);
  await expect(printed.getByRole("cell", { name: "Call first" })).toBeVisible();
  await printed.emulateMedia({ media: "print" });
  await expect(printed.getByRole("button", { name: "Print" })).toBeHidden();
  await expect(printed.getByRole("link", { name: "Companies" })).toBeHidden();

  // Who was sent stays on the list, so the company's answer has a place.
  await page.getByRole("link", { name: "Shortlist 1 done" }).click();
  await page.getByRole("button", { name: "Remove =1+1" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
});

for (const { colorScheme, viewport } of LOOKS) {
  test(`results and the shortlist meet WCAG 2.2 AA in ${colorScheme} mode at ${viewport.width}px`, async ({ browser }) => {
    test.slow();
    const context = await browser.newContext({ colorScheme, viewport });
    const page = await context.newPage();
    const { jobId, ids } = await addRun(STUDENTS, { warnings: ["MANY_FLAGGED"] });
    const { jobId: failed } = await addRun([], { status: "FAILED", error: { code: "STOPPED", message: "This run stopped." } });
    await withDatabase(async (db) => {
      const now = new Date();
      const entries = [ids[1], ids[3]].map((studentId) => ({
        _id: randomUUID() as never,
        jobId,
        studentId,
        note: "",
        overrideReason: "Strong SQL",
        stage: null,
        stoppedBy: null,
        stageDates: {},
        addedBy: "o",
        createdAt: now,
        updatedAt: now,
      }));
      await db.collection("shortlists").insertMany(entries);
      await db.collection("users").updateOne({ name: LONG_NAME, email: `${ids[1]}@college.example` }, { $set: { availableForPlacement: false } });
    });
    await openAsOfficer(page);
    const results = `/admin/jobs/${jobId}/results`;
    for (const path of [
      `${results}?group=STRONG`,
      `${results}?group=GOOD`,
      `${results}?group=NOT_ELIGIBLE`,
      `/admin/jobs/${failed}/results`,
      `/admin/jobs/${jobId}/shortlist`,
      `/admin/jobs/${failed}/shortlist`,
      `/admin/jobs/${jobId}/share`,
      `/admin/jobs/${failed}/share`,
      `/admin/jobs/${jobId}/shortlist/print`,
    ]) {
      await page.goto(path);
      await expectAccessible(page, path);
    }
    for (const [group, id] of [
      ["STRONG", ids[1]],
      ["PARTIAL", ids[3]],
      ["NEEDS_LOOK", ids[4]],
      ["NOT_ELIGIBLE", ids[6]],
    ]) {
      await page.goto(`${results}?group=${group}&student=${id}`);
      await expect(page.getByRole("article").getByText(/CGPA not known/)).toBeVisible();
      await expectAccessible(page, `${group} with a student open`);
    }
    await page.goto(`${results}?group=STRONG`);
    await page.getByLabel("Compare Asha Rao").check();
    await page.getByLabel(`Compare ${LONG_NAME}`).check();
    await page.getByRole("button", { name: "Compare 2" }).click();
    await expect(page.getByText("Rows that differ come first.")).toBeVisible();
    await expectAccessible(page, "comparing");
    await context.close();
  });
}

for (const look of LOOKS) {
  test(`a student's page meets WCAG 2.2 AA and fits, ${look.colorScheme}, ${look.viewport.width} px`, async ({ browser, baseURL }) => {
    const { ids } = await addRun([
      { name: LONG_NAME, group: "PARTIAL" },
      { name: "Asha Rao", group: "STRONG" },
    ]);
    const newcomer = await addStudent({ name: "Ira Bose" });
    const context = await browser.newContext({ baseURL, ...look });
    const page = await context.newPage();
    await openAsOfficer(page);

    await page.goto(`/admin/students?q=${LONG_NAME.split(" ")[0]}`);
    await page.getByRole("link", { name: LONG_NAME }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(LONG_NAME);
    await page.goto(`/admin/students/${ids[0]}`);
    await expect(page.getByRole("heading", { name: "On no shortlist in 1 job" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Jobs" }).getByRole("link", { name: "AI Engineer Intern" })).toBeVisible();
    await expectAccessible(page, "student");

    await page.goto(`/admin/students/${newcomer.id}`);
    await expect(page.getByRole("heading", { name: "Not on any shortlist, and no resume to match" })).toBeVisible();
    await page.getByRole("link", { name: "Mark as placed" }).click();
    await page.getByLabel("Company").fill("Globex");
    await page.getByRole("button", { name: "Mark as placed" }).click();
    await expect(page.getByLabel("Role")).toHaveAccessibleDescription("Enter the role.");
    await expectAccessible(page, "mark as placed");
    await page.getByLabel("Role").fill("Data Analyst");
    await page.getByLabel("Package").fill("8.5");
    await page.getByRole("button", { name: "Mark as placed" }).click();
    await expect(page.getByRole("heading", { name: "Placed at Globex as Data Analyst" })).toBeVisible();
    await expectAccessible(page, "student placed");
    await page.getByRole("button", { name: "Undo placement" }).click();
    await expect(page.getByRole("link", { name: "Mark as placed" })).toBeVisible();
    await page.goto("/admin/students/none");
    await expect(page.getByRole("heading", { name: "This student does not exist" })).toBeVisible();
    await context.close();
  });
}

test("a student's page says what would have opened a job, with a note to copy", async ({ page }) => {
  const ai = await startAi();
  try {
    const { ids } = await addRun([{ name: "Bela Nair", group: "PARTIAL", result: { ...onlyListed("bela-page"), resumeId: "resume-bela-page" } }], {
      groups: {},
    });
    await openAsOfficer(page);
    await page.goto(`/admin/students/${ids[0]}`);
    await expect(
      page
        .getByRole("table", { name: "What would help" })
        .getByRole("row", { name: /Show work that uses/ })
        .first(),
    ).toContainText("Listed, but in no project");
    await expect(page.getByRole("heading", { name: "A note to send" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();
    await expectAccessible(page, "student with help");
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAccessible(page, "student with help on a phone");
  } finally {
    await ai.stop();
  }
});

const addSent = (jobId: string, ids: string[]) =>
  withDatabase((db) => {
    const now = new Date();
    return db.collection<{ _id: string }>("shortlists").insertMany(
      ids.map((studentId) => ({
        _id: randomUUID(),
        jobId,
        studentId,
        note: "",
        overrideReason: null,
        sentGroup: "GOOD",
        addedBy: "officer",
        createdAt: now,
        updatedAt: now,
        stage: "SENT",
        stoppedBy: null,
        stageDates: { SENT: now },
      })),
    );
  });

/** Two students sent a list to a company: one accepted, one stopped after the test. */
async function addOutcomes(jobId: string, ids: string[]): Promise<string> {
  return withDatabase(async (db) => {
    const now = new Date();
    const entry = (studentId: string, end: object) => ({
      _id: randomUUID(),
      jobId,
      studentId,
      note: "",
      overrideReason: null,
      sentGroup: "GOOD",
      addedBy: "officer",
      createdAt: now,
      updatedAt: now,
      ...end,
    });
    await db
      .collection<{ _id: string }>("shortlists")
      .insertMany([
        entry(ids[0], { stage: "ACCEPTED", stoppedBy: null, stageDates: { SENT: now, ACCEPTED: now } }),
        entry(ids[1], { stage: "SENT", stoppedBy: "TEST", stageDates: { SENT: now } }),
      ]);
    const job = await db.collection<{ _id: string; companyId: string }>("jobs").findOne({ _id: jobId });
    return job!.companyId;
  });
}

for (const look of LOOKS) {
  test(`goals and a company with outcomes meet WCAG 2.2 AA and fit, ${look.colorScheme}, ${look.viewport.width} px`, async ({ browser, baseURL }) => {
    const { jobId, ids } = await addRun([
      { name: "Asha Rao", group: "GOOD" },
      { name: "Dev Malhotra", group: "GOOD" },
    ]);
    const companyId = await addOutcomes(jobId, ids);
    const context = await browser.newContext({ baseURL, ...look });
    const page = await context.newPage();
    await openAsOfficer(page);

    // Other tests may have set goals already, because the whole team shares them.
    await page.getByRole("link", { name: /^(Set|Change) goals$/ }).click();
    await page.getByLabel("Students placed").fill("a lot");
    await page.getByRole("button", { name: "Save goals" }).click();
    await expect(page.getByLabel("Students placed")).toHaveAccessibleDescription("Enter a number.");
    await expectAccessible(page, "goals");
    for (const [label, value] of [
      ["Students placed", "75"],
      ["Never shortlisted", "50"],
      ["Days from JD", "2"],
      ["Offers per 10", "4"],
    ]) {
      await page.getByLabel(label).fill(value);
    }
    await page.getByRole("button", { name: "Save goals" }).click();
    await expect(page.getByText("Goal 75%")).toBeVisible();
    await expect(page.getByRole("link", { name: "Change goals" })).toBeVisible();
    // A list sent on the day of the JD took 0 days, which is not "nothing to measure".
    await expect(page.getByText("Nothing to measure yet")).toHaveCount(0);
    await expectAccessible(page, "today with goals");

    await page.goto(`/admin/companies/${companyId}`);
    await expect(page.getByText("1 job, 1 open, 2 students sent, 1 offer")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Where our students stop" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Jobs" })).toContainText("2 of 2");
    await expectAccessible(page, "company with outcomes");
    await page.goto("/admin/companies");
    await page.getByRole("searchbox").fill("no such company");
    await expect(page.getByText("No company matches.")).toBeVisible();
    await context.close();
  });
}

test("a pasted reply of 12 names is recorded in one go, and outcomes can be corrected", async ({ page }) => {
  const names = Array.from({ length: 13 }, (_, index) => `Reply${String.fromCharCode(65 + index)} Sharma`);
  const { jobId, ids } = await addRun(names.map((name) => ({ name, group: "GOOD" as const })));
  await openAsOfficer(page);
  await page.goto(`/admin/jobs/${jobId}/outcomes`);
  await expect(page.getByRole("heading", { name: "Acme does not have the list yet" })).toBeVisible();
  await expectAccessible(page, "outcomes before sending");
  await addSent(jobId, ids);
  await page.reload();
  await expect(page.getByRole("heading", { name: "0 of 13 are placed at Acme" })).toBeVisible();

  await test.step("paste", async () => {
    const started = Date.now();
    await page.getByRole("link", { name: "Paste a reply" }).click();
    await page.getByLabel("Names or emails").fill([...names.slice(0, 12), "Zoya Khan"].join("\n"));
    await page.getByRole("button", { name: "Record", exact: true }).click();
    await expect(page.getByText("12 students recorded: Interviewed")).toBeVisible();
    expect(Date.now() - started).toBeLessThan(30_000);
    await expect(page.getByText("is not a name on this list")).toBeVisible();
    await expectAccessible(page, "a pasted reply");
    await page.getByRole("link", { name: "Done", exact: true }).click();
    // The page goes back to its top once it is there.
    await expect(page.getByRole("region", { name: "What was recorded" })).toBeHidden();
    await expect(page.getByRole("button", { name: "12 Interviewed" })).toBeVisible();
  });

  await test.step("a reason for the one left behind", async () => {
    await page.getByRole("button", { name: "Pick a reason: ReplyM Sharma" }).click();
    await page.getByRole("menuitem", { name: "After the test" }).click();
    await expect(page.getByRole("row", { name: "ReplyM Sharma" })).toContainText("After the test");
  });

  await test.step("accept, with the package", async () => {
    await page.getByLabel("Select ReplyA Sharma").check();
    await expectAccessible(page, "outcomes with a selection");
    await page.getByRole("button", { name: "Move to" }).click();
    await page.getByRole("menuitem", { name: "Accepted" }).click();
    await expect(page.getByRole("heading", { name: "1 of 13 are placed at Acme" })).toBeVisible();
    await page.getByLabel("Package of ReplyA Sharma").fill("12.5");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  });

  await test.step("a wrong move back asks first", async () => {
    await page.getByLabel("Select ReplyA Sharma").check();
    await page.getByRole("button", { name: "Move to" }).click();
    await page.getByRole("menuitem", { name: "Interviewed" }).click();
    await expect(page.getByText("ReplyA Sharma did not change: already further than this.")).toBeVisible();
    await page.getByRole("button", { name: "Move back anyway" }).click();
    await expect(page.getByRole("heading", { name: "0 of 13 are placed at Acme" })).toBeVisible();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessible(page, "outcomes on a phone");
});

test("Why accounts for every student, and Ask shows where an answer comes from", async ({ page }) => {
  const { jobId, ids } = await addRun();
  await openAsOfficer(page);
  await page.goto(`/admin/jobs/${jobId}/why`);
  await expect(page.getByRole("heading", { name: /^3 good matches from \d+ students\./ })).toBeVisible();
  await expectAccessible(page, "why");
  await page.getByText("Good or strong match").click();
  await expect(page.getByRole("link", { name: "Asha Rao" })).toBeVisible();

  const turn = {
    id: "t1",
    runId: "r",
    askedAt: new Date(),
    outcome: "ANSWERED",
    question: "What did S1 build?",
    answer: "S1 built the order page [p1].",
    students: [{ label: "S1", studentId: ids[0], name: "Asha Rao" }],
    proof: [{ label: "p1", studentId: ids[0], resumeId: "x", title: "Shop", quote: "Built the order page in React" }],
    steps: ["searchProof"],
    table: null,
    changes: [],
    studentsSearched: 6,
  };
  const events = [
    { type: "step", tool: "searchProof" },
    { type: "answer", threadId: "th", turn, questionsLeft: 19 },
  ];
  let isDown = true;
  await page.route("**/assistant", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    if (isDown)
      return route.fulfill({ status: 503, json: { ok: false, error: { code: "UNAVAILABLE", message: "The assistant can't answer right now." } } });
    return route.fulfill({ contentType: "application/jsonl", body: events.map((event) => `${JSON.stringify(event)}\n`).join("") });
  });
  await page.getByRole("button", { name: "Ask Prism" }).click();
  const panel = page.getByRole("dialog", { name: "Ask Prism" });
  await expect(panel.getByLabel("Question")).toBeFocused();
  await panel.getByRole("button", { name: "Who used React in real work?" }).click();
  await expect(panel.getByText("can't answer right now")).toBeVisible();
  isDown = false;
  await panel.getByRole("button", { name: "Ask again" }).click();
  await expect(panel.getByText("Asha Rao built the order page")).toBeVisible();
  await expect(panel.getByText("What did Asha Rao build?")).toBeVisible();
  await expect(panel.getByText('"Built the order page in React"')).toBeVisible();
  await expectAccessible(page, "ask");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessible(page, "ask on a phone");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(page.getByRole("button", { name: "Ask Prism" })).toBeFocused();
  await expectAccessible(page, "why on a phone");
});
