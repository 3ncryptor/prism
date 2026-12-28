import { z } from "zod";

/** The whole "My facts" form. Null means unknown, so an empty CGPA is never read as zero. */
export const profileInputSchema = z.object({
  cgpa: z.number().positive("Leave it empty if you don't know it.").max(10, "CGPA is at most 10.").nullable(),
  branch: z.string().trim().min(1).max(100).nullable(),
  /** Year of graduation. */
  batch: z.number().int().min(2000).max(2100).nullable(),
  phone: z.string().trim().min(1).max(30).nullable(),
  availableForPlacement: z.boolean(),
});
export type ProfileInput = z.infer<typeof profileInputSchema>;
