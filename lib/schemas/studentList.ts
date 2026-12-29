import { z } from "zod";
import { BRANCHES } from "@/lib/config/branches";
import { PLACEMENT_STATUSES } from "@/lib/schemas/placement";
import { resumeRoleSchema } from "@/lib/schemas/resume";
import { optional } from "@/lib/schemas/zodHelpers";

/** The ready-made filters of O9. */
export const STUDENT_VIEWS = ["ALL", "PLACED", "IN_PROCESS", "NOT_PLACED", "NOT_SHORTLISTED", "NO_RESUME"] as const;
export type StudentView = (typeof STUDENT_VIEWS)[number];

export const OTHER_BRANCH = "OTHER";
const MAX_CGPA = 10;

const cgpa = optional(z.coerce.number("Enter a number.").min(0, "Enter 0 or more.").max(MAX_CGPA, `Enter ${MAX_CGPA} or less.`));

export const studentFilterSchema = z.object({
  /** Part of the name. */
  q: optional(z.string().trim().max(100)),
  view: z.preprocess((value) => value || undefined, z.enum(STUDENT_VIEWS).default("ALL")),
  role: optional(resumeRoleSchema),
  skill: optional(z.string().max(60)),
  branch: optional(z.enum([...(Object.keys(BRANCHES) as (keyof typeof BRANCHES)[]), OTHER_BRANCH])),
  minCgpa: cgpa,
  maxCgpa: cgpa,
});
export type StudentFilter = z.infer<typeof studentFilterSchema>;

/** `cursor` is the ID of the last student already shown. */
export const studentPageSchema = studentFilterSchema.extend({
  cursor: optional(z.string().regex(/^[0-9a-f]{24}$/, "This list is out of date.")),
});

const resumeInUse = z.object({
  role: resumeRoleSchema,
  suggestedRoles: z.array(resumeRoleSchema).default([]),
  activeVersionId: z.string(),
  createdAt: z.date(),
});

export const listedStudentSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  cgpa: z.number().nullish(),
  branch: z.string().nullish(),
  batch: z.number().nullish(),
  resumes: z.array(resumeInUse),
  shortlisted: z.number(),
  status: z.enum(PLACEMENT_STATUSES),
});
export type ListedStudent = z.infer<typeof listedStudentSchema>;
