import { z } from "zod";

/** The same limits as ai/prism/models/checklist.py, which checks a checklist again before it is used. */
export const MAX_ITEMS = 12;
export const MAX_CORE = 3;
export const MAX_ITEM_TEXT = 200;
const MAX_SKILLS = 20;
const MAX_CHOICES = 30;
const MAX_EXPERIENCE_MONTHS = 120;

const skillNames = z.array(z.string().min(1).max(60)).max(MAX_SKILLS, `Use at most ${MAX_SKILLS} skills.`);

/** What the officer can change. */
const itemInputSchema = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/),
  kind: z.enum(["MUST", "NICE"]),
  core: z.boolean(),
  text: z
    .string()
    .trim()
    .min(1, "Say what the job needs.")
    .max(MAX_ITEM_TEXT, `Use at most ${MAX_ITEM_TEXT} characters.`),
  skills: skillNames,
  /** True when one of `skills` is enough. */
  anyOf: z.boolean(),
  /** Skills the officer accepts instead, such as OpenShift for Kubernetes. */
  acceptEquivalents: skillNames,
  /** NAMED_SKILL: finding the skill's name is enough. NEEDS_READING: AI reads the proof. */
  check: z.enum(["NAMED_SKILL", "NEEDS_READING"]),
});
export type ChecklistItemInput = z.infer<typeof itemInputSchema>;

const itemSchema = itemInputSchema.extend({ jdQuote: z.string().nullable() });
export type ChecklistItem = z.infer<typeof itemSchema>;

export const ruleSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("BATCH"),
    anyOf: z.array(z.number().int().min(2000).max(2100)).min(1, "Choose a year.").max(MAX_CHOICES),
    blocking: z.boolean(),
  }),
  z.object({
    type: z.literal("MIN_CGPA"),
    value: z.number("Enter a number.").min(0, "Use a number from 0 to 10.").max(10, "Use a number from 0 to 10."),
    blocking: z.boolean(),
  }),
  z.object({
    type: z.literal("BRANCH"),
    anyOf: z.array(z.string().trim().min(1).max(100)).min(1, "Choose a branch.").max(MAX_CHOICES),
    blocking: z.boolean(),
  }),
  z.object({
    type: z.literal("MIN_EXPERIENCE_MONTHS"),
    value: z
      .number("Enter a number.")
      .int("Use whole months.")
      .min(1, "Use at least 1 month.")
      .max(MAX_EXPERIENCE_MONTHS, `Use at most ${MAX_EXPERIENCE_MONTHS} months.`),
    blocking: z.boolean(),
  }),
]);
export type Rule = z.infer<typeof ruleSchema>;
export type RuleType = Rule["type"];

const hasRepeats = (values: string[]) => new Set(values).size < values.length;
const rulesSchema = z
  .array(ruleSchema)
  .refine((rules) => !hasRepeats(rules.map(({ type }) => type)), "Each kind of rule can be used once.");

export const previewInputSchema = z.object({ rules: rulesSchema });

/** Which state of the checklist the officer was looking at. */
const seenSchema = z.object({ version: z.number().int().min(1), revision: z.number().int().min(0) });
export const approveInputSchema = seenSchema;

export const checklistInputSchema = seenSchema.extend({
  items: z
    .array(itemInputSchema)
    .max(MAX_ITEMS, `A checklist holds at most ${MAX_ITEMS} requirements.`)
    .refine((items) => !hasRepeats(items.map(({ id }) => id)), "Two requirements have the same ID.")
    .refine((items) => items.filter(({ core }) => core).length <= MAX_CORE, `Up to ${MAX_CORE} requirements can be core.`)
    .superRefine((items, context) =>
      items.forEach((item, index) => {
        const problem = problemWith(item);
        if (problem) context.addIssue({ code: "custom", path: [index, problem.field], message: problem.message });
      }),
    ),
  rules: rulesSchema,
});
export type ChecklistInput = z.infer<typeof checklistInputSchema>;

function problemWith(item: ChecklistItemInput): { field: keyof ChecklistItemInput; message: string } | null {
  if (item.core && item.kind !== "MUST") return { field: "core", message: "Only a must-have can be core." };
  if (item.check === "NAMED_SKILL" && item.skills.length === 0) {
    return { field: "skills", message: "Choose a skill, or let Prism read the proof." };
  }
  if (item.acceptEquivalents.length > 0 && !item.anyOf && item.skills.length !== 1) {
    return { field: "acceptEquivalents", message: "This needs one skill, or any one of several." };
  }
  return null;
}

/**
 * One version of a checklist in `checklists`. The AI service writes the first draft
 * (ai/prism/store/checklists.py), the web app writes everything after that.
 */
export const checklistSchema = z.object({
  _id: z.string(),
  jobId: z.string(),
  version: z.number(),
  /** Goes up with every change by an officer, so a second officer can't overwrite it unseen. */
  revision: z.number(),
  /** False while it is exactly what Prism drafted. */
  isEdited: z.boolean(),
  status: z.enum(["DRAFT", "APPROVED"]),
  items: z.array(itemSchema),
  rules: z.array(ruleSchema),
  notCheckable: z.array(z.string()),
  unfair: z.array(z.string()),
  /** Whether the JD holds orders meant for AI. Null: nobody has looked. */
  hasOrder: z.boolean().nullable(),
  roleTags: z.array(z.string()),
  jdText: z.string(),
  source: z.enum(["FORM", "TEXT", "SCAN"]),
  draftedBy: z.enum(["AI", "SKILL_LIST", "NOBODY"]),
  notes: z.array(z.string()),
  /** The boxes of the college form. Written by the AI service, copied as they are. */
  form: z.record(z.string(), z.string()).nullable(),
  schemaVersion: z.number(),
  approvedAt: z.date().nullable(),
  approvedBy: z.string().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type Checklist = z.infer<typeof checklistSchema>;
