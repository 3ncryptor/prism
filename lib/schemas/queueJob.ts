import { z } from "zod";

/** One document in `jobQueue`. ai/prism/jobs/queue.py has the same fields and changes them while a job runs. */
export const queueJobSchema = z.object({
  _id: z.string(),
  /** One job per key, for ever. Put a version in it if the same work may be needed again. */
  key: z.string().min(1),
  /** A name from ai/prism/jobs/handlers.py. */
  type: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
  studentId: z.string().nullable(),
  state: z.enum(["WAITING", "RUNNING", "DONE", "FAILED"]),
  stage: z.string().nullable(),
  progress: z.record(z.string(), z.unknown()),
  attempts: z.number(),
  claim: z.number(),
  leaseUntil: z.date().nullable(),
  slot: z.number().nullable(),
  runAfter: z.date(),
  waitReason: z.string().nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  restartAskedAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
  finishedAt: z.date().nullable(),
});
export type QueueJob = z.infer<typeof queueJobSchema>;

export interface NewQueueJob {
  key: string;
  type: string;
  payload: Record<string, unknown>;
  /** Set for work a student started, so one student can't fill the queue. */
  studentId?: string;
}
