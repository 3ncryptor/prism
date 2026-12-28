import { z } from "zod";

const MAX_NOTE = 300;
const MAX_REASON = 200;

/** What happens after the company has the list. Feature 4.9 records it, by hand. */
export const STAGES = ["SENT", "INTERVIEWED", "OFFER", "ACCEPTED"] as const;
export const STOP_REASONS = ["TEST", "INTERVIEW_DEPTH", "COMMUNICATION", "WITHDREW", "ROLE_FILLED", "OTHER"] as const;
const stageSchema = z.enum(STAGES);

/** One student on the shortlist of one job, in `shortlists`. */
export const shortlistEntrySchema = z.object({
  _id: z.string(),
  jobId: z.string(),
  studentId: z.string(),
  note: z.string(),
  /** Why the officer chose someone Prism did not call Strong or Good. */
  overrideReason: z.string().nullable(),
  /** Null until the list was sent. */
  stage: stageSchema.nullable(),
  stoppedBy: z.enum(STOP_REASONS).nullable(),
  /** The day each stage was reached. */
  stageDates: z.partialRecord(stageSchema, z.date()),
  addedBy: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type ShortlistEntry = z.infer<typeof shortlistEntrySchema>;

const oneLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .refine((text) => !/[\r\n]/.test(text), "Use one line.");

/** A missing field stays as it is. */
export const shortlistInputSchema = z.object({ note: oneLine(MAX_NOTE).optional(), reason: oneLine(MAX_REASON).optional() });
export type ShortlistInput = z.infer<typeof shortlistInputSchema>;

export const exportQuerySchema = z.object({ format: z.enum(["csv", "print"], "Choose csv or print.").default("csv") });
