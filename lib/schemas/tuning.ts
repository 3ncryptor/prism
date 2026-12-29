import { z } from "zod";

/** The five numbers a team may change for one job (buildPlan.md section 11.10). ai/prism/models/tuning.py checks the same limits. */
export const TUNING_LIMITS = {
  good: { min: 30, max: 74 },
  strong: { min: 60, max: 95 },
  goodCoreMisses: { min: 0, max: 2 },
  listed: { min: 0, max: 0.7 },
  nice: { min: 0, max: 0.4 },
} as const;

const within = ({ min, max }: { min: number; max: number }) => z.number().min(min, `Use at least ${min}.`).max(max, `Use at most ${max}.`);

export const tuningSchema = z
  .object({
    good: within(TUNING_LIMITS.good),
    strong: within(TUNING_LIMITS.strong),
    goodCoreMisses: within(TUNING_LIMITS.goodCoreMisses).int("Use a whole number."),
    listed: within(TUNING_LIMITS.listed),
    nice: within(TUNING_LIMITS.nice),
  })
  .refine(({ good, strong }) => strong > good, { path: ["strong"], message: "Strong must start above Good." });
export type Tuning = z.infer<typeof tuningSchema>;

/** Without `tuning` the answer is about the numbers the run has now. */
export const tunePreviewInputSchema = z.object({ tuning: tuningSchema.optional() });
export const tuneInputSchema = z.object({ tuning: tuningSchema });
