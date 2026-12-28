import { z } from "zod";

const MAX_NAME = 100;
const MAX_NOTES = 2000;

export const companySchema = z.object({
  _id: z.string(),
  name: z.string(),
  /** The name without case or spaces, so "Acme" and "ac me" are one company. */
  nameKey: z.string(),
  notes: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type Company = z.infer<typeof companySchema>;

/** Also drops characters nobody can see, which would make two names look the same. */
export function companyNameKey(name: string): string {
  return name.normalize("NFKC").toLowerCase().replace(/[\s\p{C}]/gu, "");
}

export const companyInputSchema = z.object({
  name: z
    .string()
    .trim()
    .max(MAX_NAME, `Use at most ${MAX_NAME} characters.`)
    .refine((name) => companyNameKey(name) !== "", "Enter the company's name."),
});

export const companyNotesSchema = z.object({
  notes: z.string().trim().max(MAX_NOTES, `Use at most ${MAX_NOTES} characters.`),
});
