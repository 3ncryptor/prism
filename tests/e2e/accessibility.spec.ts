import { test } from "@playwright/test";
import { expectAccessible, LOOKS } from "./accessibility";
import { signIn } from "./helpers";
import { addPublishedResults, addReadyResume, addReview, addStudent } from "./records";

const PUBLIC = [
  "/",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password?token=x",
  "/reset-password",
  "/verify-email",
  "/join?token=x",
  "/join",
  "/no-such-page",
];

for (const look of LOOKS) {
  const name = `${look.colorScheme}, ${look.viewport.width} px`;

  test(`public pages meet WCAG 2.2 AA and fit, ${name}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...look });
    const page = await context.newPage();
    for (const path of PUBLIC) {
      await page.goto(path);
      await expectAccessible(page, path);
    }
    await context.close();
  });

  test(`student pages meet WCAG 2.2 AA and fit, ${name}`, async ({ browser, baseURL }) => {
    const student = await addStudent();
    const resumeId = await addReadyResume(student.id);
    await addReview(resumeId);
    const jobIds = await addPublishedResults(student.id);
    const context = await browser.newContext({ baseURL, ...look });
    const page = await context.newPage();
    await signIn(page, student.email, student.password);
    await page.waitForURL("**/student");
    for (const path of [
      "/student",
      "/student/resumes?role=SDE",
      `/student/resumes/${resumeId}`,
      `/student/resumes/${resumeId}?view=read`,
      ...jobIds.map((id) => `/student/results/${id}`),
      "/student/resumes/none",
      "/student/profile",
      "/student/results",
      "/account",
    ]) {
      await page.goto(path);
      await expectAccessible(page, path);
    }
    await context.close();
  });
}
