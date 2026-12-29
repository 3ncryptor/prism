import { z } from "zod";
import { AiServiceError, callAi } from "@/lib/ai-client/client";
import type { components } from "@/lib/ai-client/types";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { ApiError } from "@/lib/http/errors";
import { logger } from "@/lib/logger";
import { GROUPS, type Group } from "@/lib/schemas/run";
import { tuningSchema, type Tuning } from "@/lib/schemas/tuning";
import { recordAudit } from "@/lib/services/auditService";

export interface TunePreview {
  tuning: Tuning;
  /** What every job starts from. */
  usual: Tuning;
  groups: Partial<Record<Group, number>>;
  /** Students in each step of five points, from 0 to 100, by group. */
  scores: Partial<Record<Group, number>>[];
  /** Names of those who would join or leave Strong and Good, the best first. */
  comesIn: string[];
  leaves: string[];
  /** Good students that earlier results had put too low, and how many of them these numbers would find. Null while there are too few cases to say anything. */
  missedBefore: { cases: number; found: number } | null;
}

const TIMEOUT_MS = 20_000;
/** Fewer than this can fit any setting by chance. */
const MIN_CASES = 5;
/** The newest ones. More would only make the answer slower. */
const MAX_CASES = 300;

const groupsSchema = z.partialRecord(z.enum(GROUPS), z.number());
const previewSchema: z.ZodType<components["schemas"]["TunePreview"]> = z.object({
  tuning: tuningSchema,
  usual: tuningSchema,
  groups: groupsSchema,
  scores: z.array(groupsSchema),
  comesIn: z.array(z.string()),
  leaves: z.array(z.string()),
  cases: z.number(),
  found: z.number(),
}) as never;
const tunedSchema: z.ZodType<components["schemas"]["Tuned"]> = z.object({ groups: groupsSchema }) as never;

/** What other numbers would do to a finished run. Nothing is saved, and no AI is called. */
export async function previewTuning(runId: string, tuning: Tuning | undefined, officerId: string): Promise<TunePreview> {
  const body = { runId, tuning: tuning ?? null, cases: await findCases() };
  const answer = await ask(
    runId,
    callAi("post", "/internal/runs/tune-preview", { actor: asOfficer(officerId), body, schema: previewSchema, timeoutMs: TIMEOUT_MS }),
  );
  const people = await userRepository.findByIds([...answer.comesIn, ...answer.leaves]);
  const nameOf = new Map(people.map(({ _id, name }) => [_id.toString(), name]));
  const names = (ids: string[]) => ids.map((id) => nameOf.get(id) ?? "Deleted student");
  const { cases, found } = answer;
  return {
    tuning: answer.tuning,
    usual: answer.usual,
    groups: answer.groups as TunePreview["groups"],
    scores: answer.scores as TunePreview["scores"],
    comesIn: names(answer.comesIn),
    leaves: names(answer.leaves),
    missedBefore: cases >= MIN_CASES ? { cases, found } : null,
  };
}

/** Ranks the run again with these numbers and keeps them for the job. Refused while students can see the run. */
export async function applyTuning(runId: string, tuning: Tuning, officerId: string): Promise<{ groups: TunePreview["groups"] }> {
  const { groups } = await ask(
    runId,
    callAi("post", "/internal/runs/tune", { actor: asOfficer(officerId), body: { runId, tuning }, schema: tunedSchema, timeoutMs: TIMEOUT_MS }),
  );
  await recordAudit({ action: "RUN_TUNED", actorId: officerId, targetId: runId });
  return { groups: groups as TunePreview["groups"] };
}

const asOfficer = (id: string) => ({ id, role: "ADMIN" as const });

/** Students whom a company took or an officer added by hand. The AI service keeps those that Prism had below Good. */
async function findCases(): Promise<{ runId: string; studentId: string }[]> {
  const entries = await shortlistRepository.listTaken(MAX_CASES);
  const runs = await runRepository.findNewest([...new Set(entries.map(({ jobId }) => jobId))], ["DONE"]);
  const runOf = new Map(runs.map(({ jobId, _id }) => [jobId, _id]));
  return entries.flatMap(({ jobId, studentId }) => {
    const runId = runOf.get(jobId);
    return runId ? [{ runId, studentId }] : [];
  });
}

async function ask<T>(runId: string, call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (!(error instanceof AiServiceError)) throw error;
    if (error.code === "NOT_FOUND") throw new ApiError("NOT_FOUND", "This run does not exist or is not finished.");
    if (error.code === "PUBLISHED") throw new ApiError("CONFLICT", "Students can see these results. Hide them before you tune.");
    if (error.code === "CHANGED") throw new ApiError("CONFLICT", "New results are being added to this run. Try again in a minute.");
    logger.error({ err: error, runId }, "A run could not be tuned");
    throw new ApiError("INTERNAL", "Prism could not work this out right now. Try again.");
  }
}
