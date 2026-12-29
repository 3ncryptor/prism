import type { RuleType } from "@/lib/schemas/checklist";
import type { ResultNote } from "@/lib/schemas/runResult";
import type { ResultToLookAt } from "@/lib/db/repositories/runResultRepository";
import { draftStateOf } from "@/lib/services/draftStage";
import { stageOf, type JobFacts } from "@/lib/today/jobs";
import { reachedAt } from "@/lib/today/kpis";

interface JobRef {
  jobId: string;
  company: string;
  title: string;
  /** Since when it waits for an officer. */
  since: Date;
}

/** Why a student needs a look: a missing fact, or something about the resume. OTHER: nothing could be checked. */
export type LookReason = RuleType | ResultNote | "OTHER";

/** Things only an officer can do. */
export type Todo =
  | (JobRef & { kind: "APPROVE_CHECKLIST"; rules: number })
  | (JobRef & { kind: "DRAFT_FAILED"; message: string; canRetry: boolean })
  | (JobRef & { kind: "START_MATCHING" })
  | (JobRef & { kind: "RUN_FAILED"; message: string })
  | (JobRef & { kind: "SETTLE"; runId: string; students: number; reasons: { reason: LookReason; students: number }[] })
  | (JobRef & { kind: "NEW_RESULTS"; runId: string; students: number; strong: number })
  | (JobRef & { kind: "RECORD_OUTCOMES"; students: number })
  | { kind: "NO_RESUME"; since: null; students: number; branches: { branch: string | null; students: number }[] };

const DAY_MS = 24 * 60 * 60 * 1000;
const OUTCOMES_AFTER_DAYS = 7;
const FAILED_RUN = "Something went wrong. Start the run again.";

/** The longest waiting first. Students without a resume come last, because they have to act themselves. */
export function findTodos(jobs: JobFacts[], withoutResume: { branch: string | null }[], now: Date): Todo[] {
  const ofJobs = jobs
    .flatMap((facts) => [...(facts.records.job.isOpen ? forOpenJob(facts) : []), ...toRecord(facts, now)])
    .sort((a, b) => a.since.getTime() - b.since.getTime());
  return withoutResume.length === 0 ? ofJobs : [...ofJobs, { kind: "NO_RESUME", since: null, students: withoutResume.length, branches: countBranches(withoutResume) }];
}

type JobTodo = Exclude<Todo, { kind: "NO_RESUME" }>;

function forOpenJob(facts: JobFacts): JobTodo[] {
  const { records, newestRun, doneRun, unsettled, waiting } = facts;
  const { stage, since } = stageOf(facts);
  const job = refOf(facts, since);
  const step: JobTodo[] = [];
  if (stage === "CHECKLIST") step.push({ ...job, kind: "APPROVE_CHECKLIST", rules: records.checklist.rules.length });
  if (stage === "READY_TO_MATCH") step.push({ ...job, kind: "START_MATCHING" });
  if (stage === "RUN_FAILED") step.push({ ...job, kind: "RUN_FAILED", message: newestRun?.error?.message || FAILED_RUN });
  if (stage === "DRAFT_FAILED") {
    const { error } = draftStateOf(records.checklist, records.queueJob);
    step.push({ ...job, kind: "DRAFT_FAILED", message: error?.message ?? "", canRetry: error?.canRetry ?? false });
  }
  // Answers belong to a version of the checklist, so they are not asked for one that is out of date.
  if (stage === "REVIEWING" && doneRun && unsettled.length > 0) {
    const doneAt = doneRun.finishedAt ?? doneRun.createdAt;
    step.push({ ...refOf(facts, doneAt), kind: "SETTLE", runId: doneRun._id, students: unsettled.length, reasons: countReasons(unsettled) });
  }
  if (waiting) {
    const { runId, count, strong } = waiting;
    step.push({ ...refOf(facts, waiting.since), kind: "NEW_RESULTS", runId, students: count, strong });
  }
  return step;
}

/** Also for a closed job: a company often closes it before the officer has written down what happened. */
function toRecord(facts: JobFacts, now: Date): JobTodo[] {
  const quiet = facts.entries.filter(({ stage, stoppedBy }) => stage === "SENT" && !stoppedBy);
  const sentAt = quiet.flatMap((entry) => reachedAt(entry, "SENT") ?? []).filter((date) => now.getTime() - date.getTime() >= OUTCOMES_AFTER_DAYS * DAY_MS);
  if (sentAt.length === 0) return [];
  return [{ ...refOf(facts, new Date(Math.min(...sentAt.map(Number)))), kind: "RECORD_OUTCOMES", students: sentAt.length }];
}

const refOf = ({ records, company }: JobFacts, since: Date): JobRef => ({ jobId: records.job._id, company, title: records.job.title, since });

/** One student can have several reasons, so these can add up to more than the students. */
function countReasons(results: ResultToLookAt[]): { reason: LookReason; students: number }[] {
  const reasons = results.flatMap(({ rules, notes }): LookReason[] => {
    const unknown = rules.filter(({ blocking, result }) => blocking && result === "UNKNOWN").map(({ rule }) => rule as RuleType);
    const found = [...unknown, ...notes];
    return found.length > 0 ? found : ["OTHER"];
  });
  return [...Map.groupBy(reasons, (reason) => reason)]
    .map(([reason, same]) => ({ reason, students: same.length }))
    .sort((a, b) => b.students - a.students);
}

function countBranches(students: { branch: string | null }[]): { branch: string | null; students: number }[] {
  return [...Map.groupBy(students, ({ branch }) => branch)]
    .map(([branch, same]) => ({ branch, students: same.length }))
    .sort((a, b) => b.students - a.students);
}
