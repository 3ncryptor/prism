import { z } from "zod";
import { getAiServiceUrl } from "@/lib/config/env";

// Calls are signed, and types generated, from feature 1.2 (buildPlan.md section 24.3).

const HEALTH_TIMEOUT_MS = 3_000;

const aiHealthSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  database: z.enum(["ok", "down"]),
});
export type AiHealth = z.infer<typeof aiHealthSchema>;

export class AiServiceError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AiServiceError";
  }
}

export async function getAiHealth(): Promise<AiHealth> {
  const url = new URL("/internal/health", getAiServiceUrl());
  let body: unknown;
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    body = await response.json();
  } catch (error) {
    throw new AiServiceError("The AI service did not answer", { cause: error });
  }

  const parsed = aiHealthSchema.safeParse(body);
  if (!parsed.success) throw new AiServiceError("The AI service sent an unexpected answer", { cause: parsed.error });
  return parsed.data;
}
