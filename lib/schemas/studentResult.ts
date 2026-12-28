import { z } from "zod";
import { GROUPS } from "@/lib/schemas/run";

/**
 * The part of a record in `runResults` that a student's own page may be made from. Score, position,
 * confidence and notes are left out on purpose. The full record is in ai/prism/models/run_record.py.
 */
export const ownResultSchema = z.object({
  runId: z.string(),
  jobId: z.string(),
  studentId: z.string(),
  group: z.enum(GROUPS),
  rules: z.array(z.object({ rule: z.string(), result: z.enum(["PASS", "FAIL", "UNKNOWN"]), blocking: z.boolean() })),
  marks: z.array(
    z.object({
      itemId: z.string(),
      mark: z.number(),
      /** How sure the reader is that the skill is only listed (d). Null when nobody checked. */
      chances: z.object({ d: z.number() }).nullable(),
      proofItemId: z.string().nullable(),
    }),
  ),
});
export type OwnResult = z.infer<typeof ownResultSchema>;
export const OWN_RESULT_FIELDS = Object.fromEntries(Object.keys(ownResultSchema.shape).map((name) => [name, 1]));
