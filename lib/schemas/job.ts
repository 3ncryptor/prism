import { z } from "zod";
import { resumeRoleSchema } from "@/lib/schemas/resume";

const MAX_TITLE = 120;

/** One job of a company, made from its JD. Its stage is worked out in lib/services/draftStage.ts, not stored. */
export const jobSchema = z.object({
  _id: z.string(),
  companyId: z.string(),
  title: z.string(),
  /** Chosen by the officer. AI may add role tags to the checklist. */
  role: resumeRoleSchema,
  fileId: z.string(),
  /** The newest version in `checklists`, draft or approved. */
  checklistVersion: z.number(),
  /** False once the company stops hiring for it. */
  isOpen: z.boolean(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type Job = z.infer<typeof jobSchema>;

export const jobInputSchema = z.object({
  title: z.string("Enter the job's title.").trim().min(1, "Enter the job's title.").max(MAX_TITLE, `Use at most ${MAX_TITLE} characters.`),
  role: resumeRoleSchema,
});
export type JobInput = z.infer<typeof jobInputSchema>;
