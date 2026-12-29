import { z } from "zod";

const MAX_REASON = 300;

/** SUITABLE: the officer looked and the student can be sent. NOT_SUITABLE: looked, and will not be. */
export const DECISIONS = ["SUITABLE", "NOT_SUITABLE"] as const;

/**
 * An officer's answer for one student in Needs a look, in `settlements`. It belongs to a version of the
 * checklist and of the resume, not to a run, so a later run of the same two finds it again. The saved
 * result keeps its group and marks.
 */
export const settlementSchema = z.object({
  _id: z.string(),
  jobId: z.string(),
  studentId: z.string(),
  checklistVersion: z.number(),
  /** The version of the resume that was looked at. */
  versionId: z.string(),
  decision: z.enum(DECISIONS),
  reason: z.string(),
  decidedBy: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type Settlement = z.infer<typeof settlementSchema>;

export const settleInputSchema = z.object({
  /** The resume the officer looked at. If the result now comes from another one, nothing is saved. */
  resumeId: z.string("Load the result again.").min(1).max(100),
  decision: z.enum(DECISIONS, "Choose an answer."),
  reason: z.string("Say why in one line.").trim().min(1, "Say why in one line.").max(MAX_REASON, `Use at most ${MAX_REASON} characters.`),
});
export type SettleInput = z.infer<typeof settleInputSchema>;
