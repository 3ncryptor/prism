import { z } from "zod";
import { callAi, getAiHealth } from "@/lib/ai-client/client";
import type { components } from "@/lib/ai-client/types";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { qualityRepository, type Trouble } from "@/lib/db/repositories/qualityRepository";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { logger } from "@/lib/logger";
import { pauseOf, type ReadingPause } from "@/lib/services/runService";
import { findUnsettled } from "@/lib/services/settlementService";

export type AiUsage = components["schemas"]["AiUsage"];

/**
 * LIMIT: a free limit was reached or the model was busy. NO_ANSWER: the model did not answer.
 * REFUSED_ANSWER: it answered, and our checks did not accept it. NOT_READ: a resume. STOPPED: background work.
 */
export type ProblemKind = "LIMIT" | "NO_ANSWER" | "REFUSED_ANSWER" | "NOT_READ" | "STOPPED";
export type Problem = Trouble & { kind: ProblemKind };

export interface QualityView {
  checkedAt: Date;
  aiService: "ok" | "degraded" | "down";
  /** Null while the AI service is down. */
  usage: AiUsage | null;
  waiting: {
    /** Resumes in use that AI has not read yet, and why it does not read now. */
    reading: { count: number; pause: ReadingPause | null };
    uploads: { count: number; oldest: Date | null };
  };
  /** Of the last 7 days, the latest first. */
  problems: Problem[];
  /** Students in Needs a look, in open jobs, whom no officer has settled. */
  toSettle: number;
  /** Of runs that ended in the last 30 days. Null when there are none. */
  medianRunSeconds: number | null;
  storage: { usedBytes: number; limitBytes: number };
  /** Null until backups exist (feature 7.1). */
  lastBackupAt: Date | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** What the free plan of MongoDB Atlas holds. */
const STORAGE_LIMIT_BYTES = 512 * 1024 * 1024;

const count = z.number();
const limit = z.number().nullable();
const usageSchema: z.ZodType<AiUsage> = z.object({
  state: z.enum(["ON", "OFF", "NOT_SET"]),
  models: z.array(
    z.object({
      model: z.string(), roles: z.array(z.enum(["extract", "judge", "assist"])), requests: count, requestLimit: limit, tokens: count, tokenLimit: limit,
    }),
  ),
  resetsAt: z.string(),
});

/** Whether Prism itself works today, and what waits. */
export async function getQuality(officerId: string, now = new Date()): Promise<QualityView> {
  const week = new Date(now.getTime() - 7 * DAY_MS);
  const [aiService, usage, toSettle, unread, paused, uploads, resumes, work, calls, runTimes, usedBytes] = await Promise.all([
    getAiHealth().then(({ status }) => status, () => "down" as const),
    findUsage(officerId),
    countToSettle(),
    qualityRepository.countWaitingForAi(),
    qualityRepository.findPausedReading(),
    qualityRepository.countUnread(),
    qualityRepository.countFailedResumes(week),
    qualityRepository.countFailedJobs(week),
    qualityRepository.countFailedCalls(week),
    qualityRepository.listRunTimes(new Date(now.getTime() - 30 * DAY_MS)),
    qualityRepository.measureStorage(),
  ]);
  const problems: Problem[] = [
    ...resumes.map((trouble) => ({ ...trouble, kind: "NOT_READ" as const })),
    ...work.map((trouble) => ({ ...trouble, kind: "STOPPED" as const })),
    ...calls.map((trouble) => ({ ...trouble, kind: kindOfCall(trouble.code) })),
  ];
  return {
    checkedAt: now,
    aiService,
    usage,
    waiting: { reading: { count: unread, pause: pauseOf(paused) }, uploads },
    problems: problems.sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime()),
    toSettle,
    medianRunSeconds: median(runTimes),
    storage: { usedBytes, limitBytes: STORAGE_LIMIT_BYTES },
    lastBackupAt: null,
  };
}

async function findUsage(officerId: string): Promise<AiUsage | null> {
  try {
    return await callAi("get", "/internal/usage", { actor: { id: officerId, role: "ADMIN" }, schema: usageSchema });
  } catch (error) {
    logger.error({ err: error }, "The AI service did not say how much is used");
    return null;
  }
}

async function countToSettle(): Promise<number> {
  const open = (await jobRepository.list()).filter(({ isOpen }) => isOpen).map(({ _id }) => _id);
  const unsettled = await findUnsettled(await runRepository.findNewest(open, ["DONE"]));
  return [...unsettled.values()].reduce((sum, results) => sum + results.length, 0);
}

const LIMIT_CODES = new Set(["daily-limit", "busy", "rate-limited"]);
const SILENT_CODES = new Set(["timeout", "unavailable", "rejected"]);

/** The codes are in ai/prism/gateway/faults.py and calls.py. */
export function kindOfCall(code: string): ProblemKind {
  if (LIMIT_CODES.has(code)) return "LIMIT";
  return SILENT_CODES.has(code) || code.startsWith("unexpected-") ? "NO_ANSWER" : "REFUSED_ANSWER";
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
