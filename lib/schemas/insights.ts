import { z } from "zod";
import { BRANCHES } from "@/lib/config/branches";
import { FACTS } from "@/lib/insights/facts";
import { ALLOWED, MEASURES, SHOWS, SPLITS } from "@/lib/insights/measures";
import { resumeRoleSchema } from "@/lib/schemas/resume";
import { OTHER_BRANCH } from "@/lib/schemas/studentList";
import { optional } from "@/lib/schemas/zodHelpers";

export const INSIGHT_VIEWS = ["season", "left-behind", "skills", "outcomes"] as const;
export type InsightView = (typeof INSIGHT_VIEWS)[number];

/** Students who gave no year of graduation. They belong to no season, so they are shown on their own. */
export const UNKNOWN_SEASON = "UNKNOWN";
export type Season = number | typeof UNKNOWN_SEASON;

const day = optional(z.iso.date("Write the day as 2026-12-29."));

/**
 * The one filter line of every Insights page. Season and branch choose students. Role, company and
 * dates choose jobs, by the day their JD was uploaded.
 */
export const insightFilterFields = z.object({
  season: optional(z.union([z.literal(UNKNOWN_SEASON), z.coerce.number().int().min(2000).max(2100)], "Choose a season from the list.")),
  branch: optional(z.enum([...(Object.keys(BRANCHES) as (keyof typeof BRANCHES)[]), OTHER_BRANCH], "Choose a branch from the list.")),
  role: optional(resumeRoleSchema),
  company: optional(z.string().max(64)),
  from: day,
  to: day,
});
export type InsightFilter = z.infer<typeof insightFilterFields>;

export const inOrder = ({ from, to }: Pick<InsightFilter, "from" | "to">): boolean => !from || !to || from <= to;
export const WRONG_ORDER = { path: ["to"], message: "The last day is before the first." };
export const insightFilterSchema = insightFilterFields.refine(inOrder, WRONG_ORDER);

const MAX_VALUES = 50;
const part = z.string().max(64);
const split = z.enum(SPLITS, "Choose what to split by from the list.");

const questionFields = insightFilterFields.extend({
  measure: z.enum(MEASURES, "Choose what to count from the list."),
  show: z.enum(SHOWS, "Choose what to show from the list.").default("ALL"),
  rows: split,
  columns: split.nullable().default(null),
  /** Keeps only these parts, such as { CGPA: ["8_5_AND_UP"] }. */
  only: z.partialRecord(split, z.array(part).min(1, "Choose a value.").max(MAX_VALUES)).default({}),
  hasResume: z.boolean().optional(),
});
type QuestionFields = z.infer<typeof questionFields>;

/** One table of Explore. Every choice comes from a fixed list, and must make sense for what is counted. */
export const questionSchema = questionFields.superRefine(checkQuestion);
export type Question = z.infer<typeof questionSchema>;

/** With `cell`, the answer is who is behind that cell instead of the table. */
export const exploreInputSchema = questionFields
  .extend({ cell: z.object({ row: part.nullable(), column: part.nullable() }).optional() })
  .superRefine(checkQuestion);
export type ExploreInput = z.infer<typeof exploreInputSchema>;

function checkQuestion(question: QuestionFields, context: z.RefinementCtx): void {
  const { shows, splits } = ALLOWED[question.measure];
  const refuse = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
  if (!shows.includes(question.show)) refuse("show", "This can't be shown for what you count.");
  if (!splits.includes(question.rows)) refuse("rows", "What you count can't be split this way.");
  if (question.columns && !splits.includes(question.columns)) refuse("columns", "What you count can't be split this way.");
  if (question.columns === question.rows) refuse("columns", "Choose two different splits.");
  if (Object.keys(question.only).some((name) => !splits.includes(name as (typeof SPLITS)[number]))) refuse("only", "What you count can't be filtered this way.");
  if (!inOrder(question)) refuse(WRONG_ORDER.path[0], WRONG_ORDER.message);
}

const MAX_GROUP = 5_000;
/** STUDENTS: IDs of students. SENT: IDs of shortlist entries, because one student can be sent more than once. */
export const explainInputSchema = insightFilterFields
  .extend({
    unit: z.enum(["STUDENTS", "SENT"], "Choose students or what was sent."),
    ids: z.array(part.min(1)).min(1, "Choose a group.").max(MAX_GROUP),
    /** Facts the group was chosen by, which would only repeat the choice. */
    leaveOut: z.array(z.enum(FACTS)).default([]),
  })
  .refine(inOrder, WRONG_ORDER);
export type ExplainInput = z.infer<typeof explainInputSchema>;

export const savedViewInputSchema = z.object({
  name: z.string().trim().min(1, "Give the view a name.").max(60, "Use at most 60 characters."),
  question: questionSchema,
});
export type SavedViewInput = z.infer<typeof savedViewInputSchema>;

/** One saved table of Explore, in `savedViews`. Only the officer who made it sees it. */
export const savedViewSchema = z.object({ _id: z.string(), officerId: z.string(), name: z.string(), question: questionSchema, createdAt: z.date(), updatedAt: z.date() });
export type SavedView = z.infer<typeof savedViewSchema>;
