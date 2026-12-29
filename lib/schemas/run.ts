import { z } from "zod";

/** The same groups as ai/prism/models/run.py, best first. */
export const GROUPS = ["STRONG", "GOOD", "PARTIAL", "FEW", "NEEDS_LOOK", "NOT_ELIGIBLE"] as const;
export type Group = (typeof GROUPS)[number];

export const ACTIVE_STATUSES = ["WAITING", "RUNNING"] as const;

/** What the AI service found odd about a whole run. It changes no mark. */
export const RUN_WARNINGS = ["MANY_FLAGGED", "MARKS_CHANGED", "UNCLEAR_CHANGED"] as const;
export type RunWarning = (typeof RUN_WARNINGS)[number];

/**
 * One matching of all students against one approved checklist, in `runs`. The web app creates it.
 * ai/prism/jobs/match_run.py writes everything after `createdBy`, so those fields are missing at first.
 */
export const runSchema = z.object({
  _id: z.string(),
  jobId: z.string(),
  checklistVersion: z.number(),
  status: z.enum([...ACTIVE_STATUSES, "DONE", "FAILED"]),
  /** Students see their result only once an officer has published the run. */
  isPublished: z.boolean(),
  createdAt: z.date(),
  createdBy: z.string(),
  usesAi: z.boolean().optional(),
  students: z.number().optional(),
  resumes: z.number().optional(),
  /** Available students with no resume in use. They are counted, and are in no group. */
  withoutResume: z.number().optional(),
  resumesNotRead: z.number().optional(),
  /** Results of later resumes that wait in `runUpdates`, because this run is published. */
  newResults: z.number().optional(),
  groups: z.partialRecord(z.enum(GROUPS), z.number()).optional(),
  error: z.object({ code: z.string(), message: z.string() }).nullish(),
  /** Missing on runs made before this check existed. */
  warnings: z.array(z.enum(RUN_WARNINGS)).optional(),
  finishedAt: z.date().optional(),
});
export type Run = z.infer<typeof runSchema>;

/** `showNames`: other students see who was shortlisted. It counts only when publishing. */
export const publishRunInputSchema = z.object({ isPublished: z.boolean(), showNames: z.boolean().default(true) });
export type PublishRunInput = z.infer<typeof publishRunInputSchema>;
