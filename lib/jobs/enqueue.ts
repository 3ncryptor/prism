import type { ClientSession } from "mongodb";
import { after } from "next/server";
import { z } from "zod";
import { callAi } from "@/lib/ai-client/client";
import type { components } from "@/lib/ai-client/types";
import { jobQueueRepository } from "@/lib/db/repositories/jobQueueRepository";
import { ApiError } from "@/lib/http/errors";
import { logger } from "@/lib/logger";
import type { NewQueueJob, QueueJob } from "@/lib/schemas/queueJob";

const MAX_WAITING = 200;
const MAX_WAITING_PER_STUDENT = 2;
// The runner starts no step after 240 s, and our own function is stopped at 300 s.
const RUNNER_TIMEOUT_MS = 290_000;

type JobsRun = components["schemas"]["JobsRun"];
const jobsRunSchema: z.ZodType<JobsRun> = z.object({ finished: z.number(), left: z.number() });

export class QueueFullError extends ApiError {
  constructor() {
    super("RATE_LIMITED", "Too much work is waiting. Try again in a few minutes.");
    this.name = "QueueFullError";
  }
}

/**
 * Saves a job and starts the runner once the response is sent. The same key never gives a second job.
 * Pass a session to save a record and its job in one transaction.
 *
 * A route that calls this or `checkJob` needs `export const maxDuration = 300`.
 */
export async function enqueueJob(
  input: NewQueueJob,
  session?: ClientSession,
): Promise<{ job: QueueJob; isNew: boolean }> {
  if (!(await jobQueueRepository.findByKey(input.key))) await refuseWhenFull(input.studentId);
  const result = await jobQueueRepository.create(input, session);
  startRunnerAfterResponse();
  return result;
}

/** For a progress page. Restarts the runner if the job waits or its runner stopped. */
export async function checkJob(key: string): Promise<QueueJob | null> {
  if (await jobQueueRepository.takeRestart(key)) startRunnerAfterResponse();
  return jobQueueRepository.findByKey(key);
}

/** Works through waiting jobs, for up to 5 minutes. */
export async function callRunner(): Promise<JobsRun> {
  return callAi("post", "/internal/jobs/run", {
    actor: { id: "system", role: "SYSTEM" },
    schema: jobsRunSchema,
    timeoutMs: RUNNER_TIMEOUT_MS,
  });
}

/** Two requests at the same moment can pass this together. A few jobs over the limit do no harm. */
async function refuseWhenFull(studentId?: string): Promise<void> {
  const isFull = (await jobQueueRepository.countWaiting(MAX_WAITING)) >= MAX_WAITING;
  const isStudentFull =
    studentId !== undefined &&
    (await jobQueueRepository.countWaiting(MAX_WAITING_PER_STUDENT, studentId)) >= MAX_WAITING_PER_STUDENT;
  if (isFull || isStudentFull) throw new QueueFullError();
}

function startRunnerAfterResponse(): void {
  after(async () => {
    try {
      await callRunner();
    } catch (error) {
      // The job is saved, so the next check of its progress page tries again.
      logger.error({ err: error }, "The job runner did not answer");
    }
  });
}
