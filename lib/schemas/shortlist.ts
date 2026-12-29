import { z } from "zod";
import { packageSchema } from "@/lib/schemas/placement";
import { GROUPS } from "@/lib/schemas/run";

const MAX_NOTE = 300;
const MAX_REASON = 200;

/** What happens after the company has the list. Feature 4.9 records it, by hand. */
export const STAGES = ["SENT", "INTERVIEWED", "OFFER", "ACCEPTED"] as const;
export const STOP_REASONS = ["TEST", "INTERVIEW_DEPTH", "COMMUNICATION", "WITHDREW", "ROLE_FILLED", "OTHER"] as const;
export type Stage = (typeof STAGES)[number];
export type StopReason = (typeof STOP_REASONS)[number];
const stageSchema = z.enum(STAGES);

/** How far someone got. Not sent yet is -1. A later stage includes the earlier ones. */
export const stageRank = (stage: Stage | null): number => (stage === null ? -1 : STAGES.indexOf(stage));
export const hasReached = (entry: { stage: Stage | null }, stage: Stage): boolean => stageRank(entry.stage) >= stageRank(stage);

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
  /** Prism's group when the list was sent. A later run must not change what we learn from the outcome. */
  sentGroup: z.enum(GROUPS).nullish().transform((group) => group ?? null),
  /** The package of an accepted offer, in lakh a year. */
  lakhs: z.number().nullish().transform((lakhs) => lakhs ?? null),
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

const MAX_PASTED = 20_000;
const MAX_CHOSEN = 500;

/**
 * What a company answered, for students of one shortlist. Without a stage only the reason changes, and
 * the other way round. `reason: null` takes a wrong reason away.
 */
export const outcomeInputSchema = z
  .object({
    studentIds: z.array(z.string().min(1).max(64)).min(1, "Choose a student.").max(MAX_CHOSEN, `Choose at most ${MAX_CHOSEN} students.`).optional(),
    /** Names or emails, as the company wrote them. */
    pasted: z.string().max(MAX_PASTED, "This text is too long. Paste only the names.").refine((text) => text.trim() !== "", "Paste the names or emails.").optional(),
    /** Null: not sent after all. */
    stage: z.enum(STAGES, "Choose a stage from the list.").nullable().optional(),
    reason: z.enum(STOP_REASONS, "Choose a reason from the list.").nullable().optional(),
    /** The day it happened. Today when it is missing. */
    on: z.iso.date("Write the day as 2026-12-29.").optional(),
    lakhs: packageSchema.optional(),
    /** Only a correction moves someone back to an earlier stage. */
    isCorrection: z.boolean().default(false),
  })
  .refine(({ studentIds, pasted }) => (studentIds === undefined) !== (pasted === undefined), {
    path: ["pasted"],
    message: "Choose students or paste names, not both.",
  })
  .refine(({ stage, reason }) => stage !== undefined || reason !== undefined, { path: ["stage"], message: "Choose a stage or a reason." })
  .refine(({ stage, isCorrection }) => stage !== null || isCorrection, { path: ["stage"], message: "Only a correction can take a list back." })
  .refine(({ stage, reason }) => !(reason && (stage === "ACCEPTED" || stage === null)), {
    path: ["reason"],
    message: "Someone who accepted, or was never sent, was not stopped.",
  })
  .refine(({ lakhs, stage, studentIds }) => lakhs === undefined || (stage === "ACCEPTED" && studentIds?.length === 1), {
    path: ["lakhs"],
    message: "A package belongs to one student who accepted.",
  });
export type OutcomeInput = z.infer<typeof outcomeInputSchema>;
