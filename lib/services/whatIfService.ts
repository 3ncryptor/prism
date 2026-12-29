import { z } from "zod";
import { callAi } from "@/lib/ai-client/client";
import type { components } from "@/lib/ai-client/types";
import { logger } from "@/lib/logger";

export type WhatIf = components["schemas"]["WhatIf"];
export type Opening = components["schemas"]["Opening"];

const TIMEOUT_MS = 20_000;
const count = z.number();

const whatIfSchema: z.ZodType<WhatIf> = z.object({
  rules: z.array(
    z.object({ rule: z.string(), value: z.union([z.number(), z.string()]), eligible: count, goodLow: count, goodHigh: count }),
  ),
  items: z.array(z.object({ itemId: z.string(), to: z.enum(["MUST", "NICE"]), good: count, isExact: z.boolean() })),
});
const helpSchema: z.ZodType<components["schemas"]["Help"]> = z.object({
  openings: z.array(z.object({ runId: z.string(), itemId: z.string() })),
});

const asOfficer = (id: string) => ({ id, role: "ADMIN" as const });

/** What each small change of the checklist would do to this run. Null when the AI service can't say now. */
export async function findWhatIf(runId: string, officerId: string): Promise<WhatIf | null> {
  return orNull(
    callAi("post", "/internal/runs/what-if", { actor: asOfficer(officerId), body: { runId }, schema: whatIfSchema, timeoutMs: TIMEOUT_MS }),
  );
}

/** Which single proof would have made this student a good match, in which of these runs. */
export async function findOpenings(studentId: string, runIds: string[], officerId: string): Promise<Opening[] | null> {
  if (runIds.length === 0) return [];
  const body = { studentId, runIds };
  const answer = await orNull(
    callAi("post", "/internal/students/what-would-help", { actor: asOfficer(officerId), body, schema: helpSchema, timeoutMs: TIMEOUT_MS }),
  );
  return answer && answer.openings;
}

/** The rest of the screen is worth showing without this part. */
async function orNull<T>(call: Promise<T>): Promise<T | null> {
  try {
    return await call;
  } catch (error) {
    logger.error({ err: error }, "The AI service could not recalculate a run");
    return null;
  }
}
