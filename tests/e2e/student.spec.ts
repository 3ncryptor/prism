import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";
import { addPublishedResults, addReadyResume, addStudent, finishReading } from "./records";

const PDF = "ai/tests/fixtures/resumes/single.pdf";

test("a student uploads a resume, sees what was read, reports a mistake and stops using it", async ({ page }) => {
  const student = await addStudent();
  await signIn(page, student.email, student.password);
  await expect(page.getByText("You have no resume here yet")).toBeVisible();

  await test.step("a wrong file says what to do", async () => {
    await page.getByLabel("Role").selectOption("SDE");
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByLabel("Resume")).toHaveAccessibleDescription(/Choose a PDF file/);
    await page.getByLabel("Resume").setInputFiles({ name: "resume.docx", mimeType: "application/msword", buffer: Buffer.from("x") });
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByText("That is not a PDF")).toBeVisible();
    await page.getByLabel("Resume").setInputFiles({ name: "fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") });
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByLabel("Resume")).toHaveAttribute("aria-invalid", "true");
  });

  await test.step("the page changes by itself when the reading ends", async () => {
    await page.getByLabel("Resume").setInputFiles(PDF);
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByText("Prism is reading this resume")).toBeVisible();
    await finishReading(page.url().split("/").at(-1)!);
    await expect(page.getByText("In use")).toBeVisible();
    await expect(page.getByText("Node.js, React")).toBeVisible();
    await expect(page.getByText("Listed, but no proof")).toBeVisible();
    await page.getByText("Canteen Orders Project").click();
    await expect(page.getByText("400 students used it")).toBeVisible();
  });

  await test.step("report a mistake", async () => {
    await page.getByRole("button", { name: "Report it" }).click();
    await page.getByLabel("Which part").selectOption({ label: "Canteen Orders" });
    await page.getByLabel("What it should say").fill("I also used Redis.");
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Thanks" })).toBeVisible();
  });

  await test.step("stop using it, then delete it", async () => {
    await page.getByRole("button", { name: "Stop using" }).click();
    await expect(page.getByText("Not in use")).toBeVisible();
    await page.getByRole("link", { name: "My resumes" }).first().click();
    await expect(page.getByText("No resume is in use")).toBeVisible();
    await page.getByRole("link", { name: /^Open SDE/ }).click();
    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Yes, delete it" }).click();
    await expect(page.getByText("You have no resume here yet")).toBeVisible();
  });
});

test("a student keeps facts, and can't change those of the placement cell", async ({ page }) => {
  const student = await addStudent({ facts: { batch: { value: 2028, source: "OFFICER" } } });
  await signIn(page, student.email, student.password);
  await page.getByRole("link", { name: "My facts" }).click();
  await expect(page.getByRole("definition").filter({ hasText: "2028" })).toBeVisible();
  await expect(page.getByLabel("Graduating")).toHaveCount(0);

  await page.getByLabel("CGPA").fill("8.4/10");
  await page.getByRole("button", { name: "Save facts" }).click();
  await expect(page.getByLabel("CGPA")).toHaveAccessibleDescription(/such as 8.4/);
  await expect(page.getByLabel("CGPA")).toHaveValue("8.4/10");

  await page.getByLabel("CGPA").fill("8.4");
  await page.getByLabel("Branch").selectOption("OTHER");
  await page.getByLabel("Your branch").fill("Textile");
  await page.getByLabel("I'm available for placement").uncheck();
  await page.getByRole("button", { name: "Save facts" }).click();
  await expect(page.getByText("Facts saved.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("CGPA")).toHaveValue("8.4");
  await expect(page.getByLabel("Your branch")).toHaveValue("Textile");
  await expect(page.getByLabel("I'm available for placement")).not.toBeChecked();
});

test("another student's resume looks removed", async ({ page }) => {
  const [student, other] = [await addStudent(), await addStudent()];
  const resumeId = await addReadyResume(other.id);
  await signIn(page, student.email, student.password);
  await page.waitForURL("**/student");
  await page.goto(`/student/resumes/${resumeId}`);
  await expect(page.getByRole("heading", { name: "This resume was removed" })).toBeVisible();
});

test("a student renames and deletes the account", async ({ page }) => {
  const student = await addStudent();
  await signIn(page, student.email, student.password);
  await page.getByRole("button", { name: /^Account menu/ }).click();
  await page.getByRole("menuitem", { name: "Account" }).click();
  await page.getByLabel("Name").fill("Asha V");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Name saved.")).toBeVisible();

  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByLabel("Your password").fill("wrong");
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByText("That isn't your current password.")).toBeVisible();
  await page.getByLabel("Your password").fill(student.password);
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page).toHaveURL(/\/$/);

  await signIn(page, student.email, student.password);
  await expect(page.locator("#signin-error")).toHaveText("That email or password isn't right.");
});

test("a student reads published results, without a score", async ({ page }) => {
  const student = await addStudent();
  await signIn(page, student.email, student.password);
  await page.getByRole("link", { name: "My results" }).click();
  await expect(page.getByRole("heading", { name: "Nothing published yet" })).toBeVisible();

  await addPublishedResults(student.id);
  await page.reload();
  await expect(page.getByText("Canteen Orders")).toHaveCount(2);
  await expect(page.getByText("Needs CGPA 8.5 or more")).toBeVisible();
  await expect(page.getByText("Your placement officer is checking this one")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/score|64|position|confidence/i);
});
