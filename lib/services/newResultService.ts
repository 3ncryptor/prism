import { z } from "zod";
import { AiServiceError, callAi } from "@/lib/ai-client/client";
import type { components } from "@/lib/ai-client/types";
import { runResultRepository } from "@/lib/db/repositories/runResultRepository";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { runUpdateRepository } from "@/lib/db/repositories/runUpdateRepository";
import { ApiError } from "@/lib/http/errors";
import { logger } from "@/lib/logger";
import type { Group } from "@/lib/schemas/run";
import type { AcceptInput } from "@/lib/schemas/runResult";
import { recordAudit } from "@/lib/services/auditService";
import { findContext, toRows, type ResultRow } from "@/lib/services/resultService";

/** A result that came after the run was published, beside the one students can see. */
export interface NewResultRow extends Omit<ResultRow, "position" | "isWaiting" | "settled" | "branch" | "cgpa" | "marks"> {
  /** Null for a student who is not in the published run yet. */
  before: { group: Group; position: number | null } | null;
  /** Send it back to accept exactly this result. */
  updatedAt: Date;
}

const ACCEPT_TIMEOUT_MS = 20_000;
type Accepted = components["schemas"]["Accepted"];
const acceptedSchema: z.ZodType<Accepted> = z.object({ accepted: z.number(), left: z.number() });

async function findRun(runId: string) {
  const run = await runRepository.findById(runId);
  if (!run) throw new ApiError("NOT_FOUND", "This run does not exist.");
  return run;
}

/** Everything that waits, the oldest first. A place in the list is only known once a result is accepted. */
export async function listNewResults(runId: string): Promise<NewResultRow[]> {
  const run = await findRun(runId);
  const [context, waiting] = await Promise.all([findContext(run), runUpdateRepository.list(runId)]);
  if (!context || waiting.length === 0) return [];

  const [rows, published] = await Promise.all([
    toRows(waiting, context),
    runResultRepository.findMany(runId, waiting.map(({ studentId }) => studentId)),
  ]);
  const beforeOf = new Map(published.map(({ studentId, group, position }) => [studentId, { group, position }]));
  const savedAt = new Map(waiting.map(({ studentId, updatedAt }) => [studentId, updatedAt]));
  return rows.map(({ studentId, name, group, role, core, confidence, proof, failed }) => ({
    studentId, name, group, role, core, confidence, proof, failed,
    before: beforeOf.get(studentId) ?? null,
    updatedAt: savedAt.get(studentId)!,
  }));
}

/** All of them join the run, or none. The AI service does it, because it has the only copy of the ranking. */
export async function acceptNewResults(runId: string, { results }: AcceptInput, officerId: string): Promise<Accepted> {
  await findRun(runId);
  const answer = await askToAccept(runId, results, officerId);
  await recordAudit({ action: "RESULTS_ACCEPTED", actorId: officerId, targetId: runId });
  return answer;
}

async function askToAccept(runId: string, results: AcceptInput["results"], officerId: string): Promise<Accepted> {
  try {
    return await callAi("post", "/internal/runs/accept", {
      actor: { id: officerId, role: "ADMIN" },
      body: { runId, results },
      schema: acceptedSchema,
      timeoutMs: ACCEPT_TIMEOUT_MS,
    });
  } catch (error) {
    if (!(error instanceof AiServiceError)) throw error;
    if (error.code === "CHANGED") {
      throw new ApiError("CONFLICT", "Some of these results changed while you were looking. Load the list again.");
    }
    if (error.code === "NOT_FOUND") throw new ApiError("CONFLICT", "This run is not finished.");
    logger.error({ err: error, runId }, "New results could not be accepted");
    throw new ApiError("INTERNAL", "The results could not be added right now. Load the list again to see what is waiting.");
  }
}
