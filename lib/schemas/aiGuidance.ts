import { z } from "zod";
import type { components } from "@/lib/ai-client/types";

/** ai/prism/models/guidance.py has the same limit. */
export const MAX_GUIDANCE = 400;

export const guidanceInputSchema = z.object({
  task: z.enum(["resume_review", "assist", "jd_extract"]),
  text: z.string().trim().max(MAX_GUIDANCE, `Use at most ${MAX_GUIDANCE} characters.`),
});
export type GuidanceInput = z.infer<typeof guidanceInputSchema>;

export type AiTrial = components["schemas"]["Trial"];
export const aiTrialSchema: z.ZodType<AiTrial> = z.object({
  sample: z.string(),
  now: z.string(),
  changed: z.string(),
  checks: z.array(z.object({ name: z.string(), passed: z.boolean() })),
  passed: z.boolean(),
});

export type AiTasks = components["schemas"]["AiTasks"];
export const aiTasksSchema: z.ZodType<AiTasks> = z.object({
  tasks: z.array(
    z.object({
      id: z.string(),
      parts: z.array(z.object({ heading: z.string(), text: z.string() })),
      canGuide: z.boolean(),
      versions: z.array(z.object({ version: z.number(), text: z.string(), by: z.string().nullable(), at: z.string().nullable() })),
      isInUse: z.boolean(),
    }),
  ),
});
