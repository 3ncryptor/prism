import { todoWords } from "@/app/admin/_components/today/todoWords";

const job = { jobId: "j1", company: "Acme", title: "Intern", since: new Date() };

test("names the most common reason to look, and opens that group", () => {
  const words = todoWords({
    ...job,
    kind: "SETTLE",
    runId: "r",
    students: 9,
    reasons: [
      { reason: "MIN_CGPA", students: 6 },
      { reason: "OTHER", students: 3 },
    ],
  });
  expect(words).toMatchObject({ title: "Settle 9 students", detail: "6 without a known CGPA", href: "/admin/jobs/j1/results?group=NEEDS_LOOK" });
});

test("says when a reason has no short words", () => {
  expect(todoWords({ ...job, kind: "SETTLE", runId: "r", students: 1, reasons: [{ reason: "OTHER", students: 1 }] })).toMatchObject({
    title: "Settle 1 student",
    detail: "Prism could not decide",
  });
});

test("offers another try only when it can help", () => {
  const failed = { ...job, kind: "DRAFT_FAILED", message: "The file is broken." } as const;
  expect(todoWords({ ...failed, canRetry: true }).action).toBe("Try again");
  expect(todoWords({ ...failed, canRetry: false }).action).toBe("Write them");
});

test("students without a resume open as a list", () => {
  const words = todoWords({
    kind: "NO_RESUME",
    since: null,
    students: 3,
    branches: [
      { branch: "ME", students: 2 },
      { branch: null, students: 1 },
    ],
  });
  expect(words).toMatchObject({ title: "3 students have no resume", detail: "ME: 2, Branch not known: 1", href: "/admin/students?view=NO_RESUME" });
});
