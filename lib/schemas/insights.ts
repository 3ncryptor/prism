import { z } from "zod";
import { BRANCHES } from "@/lib/config/branches";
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
