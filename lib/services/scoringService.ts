import { z } from "zod";
import { AiServiceError, callAi } from "@/lib/ai-client/client";
import type { components } from "@/lib/ai-client/types";
import { logger } from "@/lib/logger";

export type Scoring = components["schemas"]["Scoring"];

const TIMEOUT_MS = 5_000;
const n = z.number();
const scoringSchema: z.ZodType<Scoring> = z.object({
  version: n,
  marks: z.object({ aResult: n, bUsed: n, cRelated: n, dListed: n, eNotShown: n }),
  score: z.object({
    nice: n, niceItemMax: n, coreWeight: n, experienceMax: n, monthsPerProject: n, projectMonthsMax: n, nearTie: n,
  }),
  groups: z.object({ strong: n, strongCoreUsed: n, good: n, goodCoreMin: n, goodCoreMisses: n, partial: n }),
});

/** The numbers a matching run would use now, or null while the AI service can't be reached. */
export async function getScoring(officerId: string): Promise<Scoring | null> {
  try {
    const actor = { id: officerId, role: "ADMIN" as const };
    return await callAi("get", "/internal/scoring", { actor, schema: scoringSchema, timeoutMs: TIMEOUT_MS });
  } catch (error) {
    if (!(error instanceof AiServiceError)) throw error;
    logger.error({ err: error }, "The scoring settings could not be read");
    return null;
  }
}
