import { z } from "zod";
import { BRANCHES } from "@/lib/config/branches";
import { resumeRoleSchema } from "@/lib/schemas/resume";

/** The ready-made filters of O9. "Placed" comes with the outcomes of feature 4.9. */
export const STUDENT_VIEWS = ["ALL", "NOT_SHORTLISTED", "NO_RESUME"] as const;
export type StudentView = (typeof STUDENT_VIEWS)[number];

export const OTHER_BRANCH = "OTHER";
const MAX_CGPA = 10;

/** In an address everything is text, and an empty field means "not used". */
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((value) => (value === "" ? undefined : value), schema.optional());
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
});
export type ListedStudent = z.infer<typeof listedStudentSchema>;
