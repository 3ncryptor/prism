import { z } from "zod";

const MAX_NAME = 40;
export const MAX_ALIASES = 10;
const MAX_IMPLIED = 5;

const addedSkillSchema = z.object({
  /** The label in small letters. Checklists and resumes hold this. */
  name: z.string(),
  label: z.string(),
  aliases: z.array(z.string()),
  /** Skills that using this one also proves, such as React for Next.js. */
  implies: z.array(z.string()),
});
export type AddedSkill = z.infer<typeof addedSkillSchema>;

/** What officers added to ai/data/skills.json: one record in `skills`, read by the AI service too. */
export const addedSkillsSchema = z.object({
  /** Goes up with every change. A matching run keeps the version it started with. */
  version: z.number().int(),
  skills: z.array(addedSkillSchema),
  /** Other ways to write a skill of the shipped list. */
  aliases: z.array(z.object({ skill: z.string(), alias: z.string() })),
});
export type AddedSkills = z.infer<typeof addedSkillsSchema>;

/**
 * Plain characters only: each name becomes part of a search in every resume. Two characters at
 * least, because one letter would be found everywhere.
 */
const writtenForm = z
  .string()
  .trim()
  .min(2, "Use at least 2 characters.")
  .max(MAX_NAME, `Use at most ${MAX_NAME} characters.`)
  .regex(/^[A-Za-z0-9.+#/&' -]*$/, "Use letters, digits, spaces and . + # / & ' - only.")
  .regex(/[A-Za-z]/, "Use at least one letter.")
  .regex(/^[A-Za-z0-9.].*[A-Za-z0-9+#]$/, "Start and end with a letter or digit.")
  .transform((text) => text.replace(/\s+/g, " "));

const aliasesSchema = z.array(writtenForm).max(MAX_ALIASES, `Use at most ${MAX_ALIASES} other ways to write it.`);

export const newSkillSchema = z.object({
  label: writtenForm,
  aliases: aliasesSchema,
  implies: z.array(z.string().max(60)).max(MAX_IMPLIED, `Use at most ${MAX_IMPLIED} skills.`),
});
export type NewSkill = z.infer<typeof newSkillSchema>;

export const skillNameSchema = z.object({ name: z.string().min(1).max(60) });
export const skillAliasesSchema = skillNameSchema.extend({ aliases: aliasesSchema });
