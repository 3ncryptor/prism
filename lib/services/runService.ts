import { randomUUID } from "node:crypto";
import { MongoServerError } from "mongodb";
import { inTransaction } from "@/lib/db/client";
import { updateMatches } from "@/lib/services/openJobService";
import { jobQueueRepository } from "@/lib/db/repositories/jobQueueRepository";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { ApiError } from "@/lib/http/errors";
import { checkJob, enqueueJob } from "@/lib/jobs/enqueue";
import type { QueueJob } from "@/lib/schemas/queueJob";
import type { PublishRunInput, Run, RunWarning } from "@/lib/schemas/run";
import { announce } from "@/lib/services/announcementService";
import { recordAudit } from "@/lib/services/auditService";
import { findRecords } from "@/lib/services/jobService";
import { findUnsettled } from "@/lib/services/settlementService";

const DUPLICATE_KEY = 11000;

/** STARTING: students and resumes are fixed and compared. No stage waits for AI (D112). */
export type RunStage = "STARTING" | "RANKING" | "DONE" | "FAILED";

/** Why AI reads no resumes now. LIMIT: the daily limit is used, so it goes on after the reset. */
export type ReadingPause = { reason: "LIMIT" | "BUSY" | "AI_DOWN"; until: Date };

export type RunView = Pick<Run, "jobId" | "checklistVersion" | "isPublished" | "createdAt"> & {
  id: string;
  stage: RunStage;
  /** False: marks come from code alone and the order is by fit. Null until it is known. */
  usesAi: boolean | null;
  students: number | null;
  withoutResume: number | null;
  /** Resumes in this run by what AI made of them. The rest are read later and then move by themselves. `notRead` need a look. */
  reading: { total: number; read: number; notRead: number };
  pause: ReadingPause | null;
  groups: Run["groups"];
  /** Results of later resumes. They wait until an officer accepts them, because this run is published. */
  newResults: number;
  /** Students in Needs a look that no officer has settled. 0 until the run is done. */
  toSettle: number;
  error: string | null;
  warnings: RunWarning[];
  finishedAt: Date | null;
};

const runKey = (runId: string) => `run.match:${runId}`;

/** Matches every available student. One run at a time for a job, also when two officers click together. */
export async function startRun(jobId: string, officerId: string): Promise<RunView> {
  const { checklist } = await findRecords(jobId);
  if (checklist.status !== "APPROVED") throw new ApiError("CONFLICT", "Approve the criteria first.");
  const earlier = await runRepository.findActive(jobId);
  if (earlier) await closeIfStopped(earlier, await jobQueueRepository.findByKey(runKey(earlier._id)));

  const id = randomUUID();
  try {
    await inTransaction(async (session) => {
      await runRepository.create({ _id: id, jobId, checklistVersion: checklist.version, createdBy: officerId }, session);
      await enqueueJob({ key: runKey(id), type: "run.match", payload: { runId: id } }, session);
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) {
      throw new ApiError("CONFLICT", "Prism is already matching students for this job.");
    }
    throw error;
  }
  await recordAudit({ action: "RUN_STARTED", actorId: officerId, targetId: id });
  return getRun(id);
}

/**
 * Lets students see their result of a finished run and tells them, or hides it again. Publishing one run hides the
 * job's earlier one in the same step.
 */
export async function publishRun(id: string, { isPublished, showNames }: PublishRunInput, officerId: string): Promise<RunView> {
  const run = await runRepository.findById(id);
  if (!run) throw new ApiError("NOT_FOUND", "This run does not exist.");
  try {
    const isSaved = await inTransaction(async (session) => {
      const isChanged = await runRepository.setPublished(run, isPublished, session);
      if (isChanged && isPublished) await announce(run, showNames, session);
      // Results of later resumes waited beside the published run. Now they may join it.
      if (isChanged && !isPublished) await updateMatches({ jobId: run.jobId }, session);
      return isChanged;
    });
    if (!isSaved) throw new ApiError("CONFLICT", "Only a finished run can be published.");
  } catch (error) {
    if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) {
      throw new ApiError("CONFLICT", "Someone else on the team just published a run of this job. Look at it before you publish this one.");
    }
    throw error;
  }
  await recordAudit({ action: isPublished ? "RUN_PUBLISHED" : "RUN_HIDDEN", actorId: officerId, targetId: id });
  return getRun(id);
}

/** Also starts the runner again when the run waits and its time has come, or its runner stopped. */
export async function getRun(id: string): Promise<RunView> {
  const run = await runRepository.findById(id);
  if (!run) throw new ApiError("NOT_FOUND", "This run does not exist.");
  return follow(run);
}

export async function getLatestRun(jobId: string): Promise<RunView | null> {
  const run = await runRepository.findLatest(jobId);
  return run && follow(run);
}

async function follow(run: Run): Promise<RunView> {
  // A finished run may still have work in the queue: AI reads resumes that it had not read before.
  const [queueJob, counts] = await Promise.all([checkJob(runKey(run._id)), runRepository.countResumes(run._id)]);
  const closed = await closeIfStopped(run, queueJob);
  const unsettled = closed.status === "DONE" ? (await findUnsettled([closed])).get(closed._id) : undefined;
  return toRunView(closed, queueJob, counts, unsettled?.length);
}

/** A runner that keeps dying is stopped by the queue, and then nobody has told the run. */
async function closeIfStopped(run: Run, queueJob: QueueJob | null): Promise<Run> {
  const isWorking = queueJob !== null && queueJob.state !== "FAILED";
  if (isWorking || isOver(run)) return run;
  const error = queueJob?.error ?? { code: "STOPPED", message: "This run stopped. Start it again." };
  await runRepository.fail(run._id, error);
  return { ...run, status: "FAILED", error };
}

const isOver = ({ status }: Run) => status === "DONE" || status === "FAILED";

export function toRunView(run: Run, queueJob: QueueJob | null, counts: Record<string, number>, toSettle = 0): RunView {
  const { _id: id, jobId, checklistVersion, isPublished, createdAt } = run;
  const { READ: read = 0, NOT_READ: notRead = 0, WAITING: waiting = 0 } = counts;
  return {
    id,
    jobId,
    checklistVersion,
    isPublished,
    createdAt,
    stage: stageOf(run, queueJob),
    usesAi: run.usesAi ?? null,
    students: run.students ?? null,
    withoutResume: run.withoutResume ?? null,
    reading: { total: read + notRead + waiting, read, notRead },
    pause: waiting > 0 ? pauseOf(queueJob) : null,
    groups: run.groups,
    newResults: run.newResults ?? 0,
    toSettle,
    error: run.status === "FAILED" ? (run.error?.message ?? "Something went wrong. Start the run again.") : null,
    warnings: run.warnings ?? [],
    finishedAt: run.finishedAt ?? null,
  };
}

function stageOf({ status }: Run, queueJob: QueueJob | null): RunStage {
  if (status === "DONE" || status === "FAILED") return status;
  return queueJob?.stage === "RANKING" ? "RANKING" : "STARTING";
}

export function pauseOf(queueJob: Pick<QueueJob, "state" | "waitReason" | "runAfter"> | null): ReadingPause | null {
  if (queueJob?.state !== "WAITING" || !queueJob.waitReason) return null;
  const reasons: Record<string, ReadingPause["reason"]> = { QuotaReached: "LIMIT", AI_DOWN: "AI_DOWN" };
  return { reason: reasons[queueJob.waitReason] ?? "BUSY", until: queueJob.runAfter };
}
