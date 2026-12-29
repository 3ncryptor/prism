import { z } from "zod";
import { RESUME_ROLES, type ResumeRole } from "@/lib/config/resumeRoles";

export const resumeRoleSchema = z.enum(Object.keys(RESUME_ROLES) as [ResumeRole, ...ResumeRole[]], "Choose a role from the list.");
export type { ResumeRole };

/** The states between an upload and an answer. ai/prism/jobs/read_resume.py moves a resume through them. */
export const UNFINISHED = ["UPLOADED", "READING", "SPLITTING", "INDEXING"] as const;
export const isBeingRead = ({ status }: { status: string }): boolean => (UNFINISHED as readonly string[]).includes(status);
const resumeStatusSchema = z.enum([...UNFINISHED, "READY", "FAILED"]);

const resumeErrorSchema = z.object({ code: z.string(), message: z.string(), canRetry: z.boolean() });
export type ResumeError = z.infer<typeof resumeErrorSchema>;

/**
 * One document in `resumes`. The web app creates it and owns `isPublished`. The AI service writes
 * `status`, `error`, `activeVersionId`, `needsCheck`, `hasHiddenText` and `suggestedRoles` (ai/prism/store/resumes.py).
 */
export const resumeSchema = z.object({
  _id: z.string(),
  studentId: z.string(),
  role: resumeRoleSchema,
  fileId: z.string(),
  /** Shown only to the student, because it often holds their name. Never logged or sent to AI. */
  fileName: z.string(),
  contentHash: z.string(),
  status: resumeStatusSchema,
  error: resumeErrorSchema.nullable(),
  isPublished: z.boolean(),
  /** What Prism read last. Null until the first reading is ready. */
  activeVersionId: z.string().nullable(),
  /** The layout was hard to read, so the student should check it. */
  needsCheck: z.boolean(),
  hasHiddenText: z.boolean(),
  /** What AI thinks the resume also suits, likeliest first. Empty without AI. */
  suggestedRoles: z.array(resumeRoleSchema).default([]),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type Resume = z.infer<typeof resumeSchema>;

const proofItemSchema = z.object({
  resumeVersionId: z.string(),
  itemKey: z.string(),
  type: z.enum(["PROJECT", "JOB", "CLUB", "CERTIFICATE", "ACHIEVEMENT", "SKILL_LIST", "OTHER"]),
  title: z.string(),
  text: z.string(),
  skills: z.array(z.object({ name: z.string(), use: z.enum(["USED", "LEARNING", "LISTED"]), quote: z.string() })),
  months: z.number().nullable(),
  hasOutcome: z.boolean(),
});
/** An entry of a resume without its vector. ai/prism/models/proof.py writes it. */
export const proofItemsSchema = z.array(proofItemSchema);
export type ProofItem = z.infer<typeof proofItemSchema>;

const adviceFields = { entry: z.string(), quote: z.string() };
/** What a student could fix, on the version it was written for. ai/prism/jobs/review_resume.py writes it. */
export const resumeReviewSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("READY"),
    messageToReader: z.boolean(),
    points: z.array(
      z.object({
        ...adviceFields,
        kind: z.enum(["UNCLEAR_WORK", "OWN_PART", "NO_RESULT", "EMPTY_WORDS", "LANGUAGE"]),
        problem: z.string(),
        fix: z.string(),
        /** With [blanks] for what only the student knows. Empty when there is nothing to rewrite. */
        example: z.string(),
      }),
    ),
    strengths: z.array(z.object({ ...adviceFields, why: z.string() })),
  }),
  /** Personal details could not be removed, so the resume was not sent to AI. */
  z.object({ state: z.literal("PRIVATE_DETAILS") }),
]);
export type ResumeReview = z.infer<typeof resumeReviewSchema>;

export const publishInputSchema = z.object({ isPublished: z.boolean() });

const MAX_REPORT = 1000;
export const reportInputSchema = z.object({
  /** The entry that was read wrongly. Null when something is missing altogether. */
  itemKey: z.string().max(100).nullable(),
  message: z.string().trim().min(1, "Say what is wrong.").max(MAX_REPORT, `Use at most ${MAX_REPORT} characters.`),
});
export type ReportInput = z.infer<typeof reportInputSchema>;
