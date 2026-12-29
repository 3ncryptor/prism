import { z } from "zod";
import { MAX_CORE } from "@/lib/config/checklistLimits";
import { BRANCHES, type Branch } from "@/lib/config/branches";
import { resumeRoleSchema } from "@/lib/schemas/resume";

const branches = Object.keys(BRANCHES) as [Branch, ...Branch[]];

/** What the placement team usually asks for in one role. A new job starts from it (buildPlan.md section 10). */
export const roleCriteriaSchema = z.object({
  /** Standard names from the skill list. Each becomes a must-have unless the JD names it. */
  mustHaves: z.array(z.string().min(1).max(60)).max(MAX_CORE, `Choose at most ${MAX_CORE} skills.`),
  minCgpa: z.number("Enter a number.").min(0, "Use a number from 0 to 10.").max(10, "Use a number from 0 to 10.").nullable(),
  /** Empty: any branch. */
  branches: z.array(z.enum(branches)).max(branches.length),
});
export type RoleCriteria = z.infer<typeof roleCriteriaSchema>;

export const roleCriteriaInputSchema = roleCriteriaSchema.extend({ role: resumeRoleSchema });
export type RoleCriteriaInput = z.infer<typeof roleCriteriaInputSchema>;

export const NO_CRITERIA: RoleCriteria = { mustHaves: [], minCgpa: null, branches: [] };
