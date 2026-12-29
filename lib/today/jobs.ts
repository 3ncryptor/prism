import type { Group, Run } from "@/lib/schemas/run";
import type { ResultToLookAt } from "@/lib/db/repositories/runResultRepository";
import { isGood } from "@/lib/results/losses";
import type { JobRecords } from "@/lib/services/jobService";
import { draftStateOf, isWorking } from "@/lib/services/draftStage";
import type { RunView } from "@/lib/services/runService";
import { reachedAt, type CountedEntry } from "@/lib/today/kpis";

/** Everything the first page knows about one job. */
export interface JobFacts {
  records: JobRecords;
  company: string;
  /** The newest run, whatever became of it. */
  newestRun: Run | null;
  /** The same run while it works, as its own page shows it. */
  activeRun: RunView | null;
  /** The newest run with final results. */
  doneRun: Run | null;
  /** Groups of the run whose results are shown. A run at work has those of the results so far. */
  groups: Partial<Record<Group, number>>;
  unsettled: ResultToLookAt[];
  /** Results that came after publishing, in the published run. */
  waiting: { runId: string; count: number; strong: number; since: Date } | null;
  entries: CountedEntry[];
}

export type JobStage =
  | "DRAFTING"
  | "DRAFT_FAILED"
  | "CHECKLIST"
  | "READY_TO_MATCH"
  | "MATCHING"
  | "RUN_FAILED"
  | "REVIEWING"
  | "SENT";

export interface OpenJob {
  jobId: string;
  company: string;
  title: string;
  stage: JobStage;
  /** While matching: resumes AI has read. */
  reading: RunView["reading"] | null;
  pause: RunView["pause"];
  /** Null before a run has results. */
  matches: { good: number; eligible: number } | null;
  /** Since when the job is in this stage. */
  waitingSince: Date;
}

export function stageOf({ records, newestRun, activeRun, doneRun, entries }: JobFacts): { stage: JobStage; since: Date } {
  const { job, checklist, queueJob } = records;
  const draft = draftStateOf(checklist, queueJob).stage;
  if (isWorking(draft)) return { stage: "DRAFTING", since: job.createdAt };
  if (draft === "FAILED") return { stage: "DRAFT_FAILED", since: checklist.updatedAt };

  const sent = entries.flatMap((entry) => reachedAt(entry, "SENT") ?? []);
  if (sent.length > 0) return { stage: "SENT", since: new Date(Math.min(...sent.map(Number))) };
  if (draft === "DRAFT") return { stage: "CHECKLIST", since: checklist.updatedAt };
  if (activeRun) return { stage: "MATCHING", since: activeRun.createdAt };

  const ofThisVersion = (run: Run | null) => (run?.checklistVersion === checklist.version ? run : null);
  const failed = ofThisVersion(newestRun);
  if (failed?.status === "FAILED") return { stage: "RUN_FAILED", since: failed.finishedAt ?? failed.createdAt };
  const done = ofThisVersion(doneRun);
  if (done) return { stage: "REVIEWING", since: done.finishedAt ?? done.createdAt };
  return { stage: "READY_TO_MATCH", since: checklist.approvedAt ?? checklist.updatedAt };
}

export function toOpenJob(facts: JobFacts): OpenJob {
  const { records, company, activeRun, doneRun, groups } = facts;
  const { stage, since } = stageOf(facts);
  const counts = Object.entries(groups) as [Group, number][];
  const sum = (isCounted: (group: Group) => boolean) => counts.filter(([group]) => isCounted(group)).reduce((total, [, count]) => total + count, 0);
  const hasResults = counts.length > 0 && (activeRun !== null || doneRun !== null);
  return {
    jobId: records.job._id,
    company,
    title: records.job.title,
    stage,
    reading: activeRun?.reading ?? null,
    pause: activeRun?.pause ?? null,
    matches: hasResults ? { good: sum(isGood), eligible: sum((group) => group !== "NOT_ELIGIBLE") } : null,
    waitingSince: since,
  };
}
