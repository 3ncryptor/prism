import { z } from "zod";
import { GROUPS } from "@/lib/schemas/run";
import { resumeRoleSchema } from "@/lib/schemas/resume";

/** What one matching run saves for one student, in `runResults`. ai/prism/models/run_record.py writes it. */

const chance = z.number();
export const itemMarkSchema = z.object({
  itemId: z.string(),
  /** 0 to 1. Never shown: the answer behind it is easier to check. */
  mark: z.number(),
  /** How sure the reader is of each answer: a result, used, related, only listed, not shown. */
  chances: z.object({ a: chance, b: chance, c: chance, d: chance, e: chance }).nullable(),
  basis: z.enum(["AI", "CODE_ONLY", "CODE_RAISED", "NOT_CHECKED"]),
  clear: z.boolean(),
  proofItemId: z.string().nullable(),
});
export type ItemMark = z.infer<typeof itemMarkSchema>;

const ruleCheckSchema = z.object({ rule: z.string(), result: z.enum(["PASS", "FAIL", "UNKNOWN"]), blocking: z.boolean() });
export type RuleCheck = z.infer<typeof ruleCheckSchema>;

export const NOTES = ["HIDDEN_TEXT", "MESSAGE_TO_READER", "MANY_TOOLS", "DETAILS_LEFT", "READING_FAILED", "DELETED"] as const;
export type ResultNote = (typeof NOTES)[number];

const resumeResultSchema = z.object({
  resume: z.object({ resumeId: z.string(), role: resumeRoleSchema.nullable() }),
  /** WAITING: AI has not read it yet. CODE: this run works without AI. */
  state: z.enum(["WAITING", "READ", "NOT_READ", "CODE"]),
});

/** The fields after `resumes` describe the student's best resume for this job. */
export const runResultSchema = z.object({
  runId: z.string(),
  studentId: z.string(),
  rules: z.array(ruleCheckSchema),
  /** Empty when a rule shut the student out. */
  resumes: z.array(resumeResultSchema),
  group: z.enum(GROUPS),
  /** For Needs a look: the group the marks alone would give. */
  otherwise: z.enum(GROUPS).nullable(),
  /** Null until the run is done. */
  position: z.number().nullable(),
  resumeId: z.string().nullable(),
  versionId: z.string().nullable(),
  score: z.number().nullable(),
  confidence: z.number().nullable(),
  marks: z.array(itemMarkSchema),
  notes: z.array(z.enum(NOTES)),
});
export type RunResult = z.infer<typeof runResultSchema>;

/** A result in `runUpdates`: it came after the run was published and waits for an officer. */
export const waitingResultSchema = runResultSchema.extend({ updatedAt: z.date() });
export type WaitingResult = z.infer<typeof waitingResultSchema>;

/** The few numbers of a run's settings that a screen needs (ai/prism/models/settings.py). */
export const viewSettingsSchema = z.object({
  read: z.object({ unclearBelow: z.number() }),
  groups: z.object({ strongCoreUsed: z.number() }),
  confidence: z.object({ high: z.number(), medium: z.number() }),
});
export type ViewSettings = z.infer<typeof viewSettingsSchema>;

/** An entry of a resume, as far as a quote needs it. */
export const proofEntrySchema = z.object({
  _id: z.string(),
  type: z.enum(["PROJECT", "JOB", "CLUB", "CERTIFICATE", "ACHIEVEMENT", "SKILL_LIST", "OTHER"]),
  title: z.string(),
  text: z.string(),
  skills: z.array(z.object({ name: z.string(), use: z.enum(["USED", "LEARNING", "LISTED"]), quote: z.string() })),
});
export type ProofEntry = z.infer<typeof proofEntrySchema>;

const MAX_SEARCH = 100;
export const resultsQuerySchema = z.object({
  group: z.enum(GROUPS, "Choose a group."),
  /** Where the next page starts. It comes from the page before. */
  cursor: z.coerce.number("Start from the first page.").int().min(0).max(100_000).default(0),
  /** NO: only those that nobody has settled. For the queue of Needs a look. */
  settled: z.enum(["ALL", "NO"], "Choose ALL or NO.").default("ALL"),
  search: z.string().trim().max(MAX_SEARCH, `Use at most ${MAX_SEARCH} characters.`).default(""),
});
export type ResultsQuery = z.infer<typeof resultsQuerySchema>;

const MAX_ACCEPTED = 1000;
/** `updatedAt` is the state the officer saw. A result that changed since is refused. */
export const acceptInputSchema = z.object({
  results: z
    .array(z.object({ studentId: z.string().regex(/^[0-9a-f]{24}$/, "Choose a student."), updatedAt: z.iso.datetime("Load the list again.") }))
    .min(1, "Choose at least one student.")
    .max(MAX_ACCEPTED, `Accept at most ${MAX_ACCEPTED} students at once.`)
    .refine((results) => new Set(results.map(({ studentId }) => studentId)).size === results.length, "Each student can be named once."),
});
export type AcceptInput = z.infer<typeof acceptInputSchema>;
