import type { Checklist } from "@/lib/schemas/checklist";
import type { QueueJob } from "@/lib/schemas/queueJob";

/** Where a job is between its JD and an approved checklist. */
export type DraftStage = "READING" | "DRAFTING" | "CHECKING" | "FAILED" | "DRAFT" | "APPROVED";

export interface DraftState {
  stage: DraftStage;
  /** Why the draft stopped, in words for the officer. */
  error: { message: string; canRetry: boolean } | null;
}

const WORKING: readonly DraftStage[] = ["READING", "DRAFTING", "CHECKING"];

/** The file itself is the problem, so another try gives the same answer (ai/prism/documents/extract_text.py). */
const FILE_PROBLEMS = new Set(["NOT_PDF", "TOO_BIG", "TOO_MANY_PAGES", "TOO_LONG", "LOCKED", "SLOW", "BROKEN", "NO_FILE"]);

/** Prism still writes the checklist, so nobody else may. */
export const isWorking = (stage: DraftStage): boolean => WORKING.includes(stage);

/** Worked out from the two records each time, so it can never be out of date. */
export function draftStateOf(
  checklist: Pick<Checklist, "status" | "version" | "isEdited" | "draftedBy">,
  queueJob: Pick<QueueJob, "state" | "stage" | "error"> | null,
): DraftState {
  if (checklist.status === "APPROVED") return { stage: "APPROVED", error: null };
  if (checklist.version > 1 || checklist.isEdited || queueJob?.state === "DONE") return { stage: "DRAFT", error: null };
  // A lost job. The sweep makes it again, unless the draft was already written.
  if (!queueJob) return { stage: checklist.draftedBy === "NOBODY" ? "READING" : "DRAFT", error: null };
  if (queueJob.state === "FAILED") {
    const { code, message } = queueJob.error ?? { code: "", message: "Something went wrong." };
    return { stage: "FAILED", error: { message, canRetry: !FILE_PROBLEMS.has(code) } };
  }
  const { stage } = queueJob;
  return { stage: stage === "DRAFTING" || stage === "CHECKING" ? stage : "READING", error: null };
}
