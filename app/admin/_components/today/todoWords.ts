import type { Todo, LookReason } from "@/lib/today/todo";

export interface TodoWords {
  title: string;
  detail: string;
  action: string;
  href: string;
}

const LOOK_WORDS: Partial<Record<LookReason, string>> = {
  MIN_CGPA: "without a known CGPA",
  BRANCH: "without a known branch",
  BATCH: "without a known year",
  HIDDEN_TEXT: "with hidden text in the resume",
};

const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

/** What waits for the placement team, as one line, and where to do it. */
export function todoWords(todo: Todo): TodoWords {
  if (todo.kind === "NO_RESUME") {
    const branches = todo.branches.map(({ branch, students }) => `${branch ?? "Branch not known"}: ${students}`).join(", ");
    return {
      title: `${count(todo.students, "student has", "students have")} no resume`,
      detail: branches,
      action: "Open",
      href: "/admin/students?view=NO_RESUME",
    };
  }
  const job = `/admin/jobs/${todo.jobId}`;
  switch (todo.kind) {
    case "APPROVE_CHECKLIST":
      return {
        title: "Approve the criteria",
        detail: todo.rules > 0 ? `${count(todo.rules, "rule")} to confirm` : "No rules in the JD",
        action: "Review",
        href: `${job}/checklist`,
      };
    case "DRAFT_FAILED":
      return {
        title: "Criteria could not be drafted",
        detail: todo.message,
        action: todo.canRetry ? "Try again" : "Write them",
        href: `${job}/checklist`,
      };
    case "START_MATCHING":
      return { title: "Match the students", detail: "The criteria are approved", action: "Match", href: `${job}/checklist` };
    case "RUN_FAILED":
      return { title: "The last run failed", detail: todo.message, action: "Open", href: `${job}/results` };
    case "SETTLE": {
      const [first] = todo.reasons;
      const why = first && LOOK_WORDS[first.reason];
      return {
        title: `Settle ${count(todo.students, "student")}`,
        detail: why ? `${first.students} ${why}` : "Prism could not decide",
        action: "Settle",
        href: `${job}/results?group=NEEDS_LOOK`,
      };
    }
    case "NEW_RESULTS":
      return {
        title: `${count(todo.students, "new result")} to accept`,
        detail: todo.strong > 0 ? `${todo.strong} Strong` : "None is Strong",
        action: "See them",
        href: `${job}/results`,
      };
    case "RECORD_OUTCOMES":
      return {
        title: `Record what ${todo.company} replied`,
        detail: `${count(todo.students, "student")} without an answer`,
        action: "Open",
        href: `${job}/shortlist`,
      };
  }
}
