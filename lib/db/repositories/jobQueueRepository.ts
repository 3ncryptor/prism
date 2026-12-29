import { randomUUID } from "node:crypto";
import type { ClientSession, Collection, Document } from "mongodb";
import { getDb } from "@/lib/db/client";
import { queueJobSchema, type NewQueueJob, type QueueJob } from "@/lib/schemas/queueJob";

const RESTART_PAUSE_MS = 15_000;
/** The stages of "resume.read" that follow once the resume is ready (ai/prism/jobs/read_resume.py). */
const AFTER_READY = ["READING_WORK", "SUGGESTING", "MATCHING", "REVIEWING"];

/**
 * Adds jobs and asks for restarts. ai/prism/jobs/queue.py writes everything else.
 * Times come from the database clock (`$$NOW`), because the runner compares them with it.
 */
export class JobQueueRepository {
  constructor(private readonly getCollection: () => Promise<Collection<QueueJob>>) {}

  /** Adds the job, or returns the one that already has this key unchanged. */
  async create(input: NewQueueJob, session?: ClientSession): Promise<{ job: QueueJob; isNew: boolean }> {
    const collection = await this.getCollection();
    const newJob: Document = {
      _id: randomUUID(),
      key: input.key,
      type: input.type,
      payload: input.payload,
      studentId: input.studentId ?? null,
      state: "WAITING",
      stage: null,
      progress: {},
      attempts: 0,
      claim: 0,
      leaseUntil: null,
      slot: null,
      waitReason: null,
      error: null,
      restartAskedAt: null,
      finishedAt: null,
    };
    const times = { runAfter: "$$NOW", createdAt: "$$NOW", updatedAt: "$$NOW" };
    const isMissing = { $eq: [{ $type: "$state" }, "missing"] };
    const result = await collection.findOneAndUpdate(
      { key: input.key },
      // $literal keeps a payload text such as "$name" from being read as a field.
      [{ $replaceWith: { $cond: [isMissing, { $mergeObjects: [{ $literal: newJob }, times] }, "$$ROOT"] } }],
      { upsert: true, returnDocument: "after", includeResultMetadata: true, session },
    );
    return { job: queueJobSchema.parse(result.value), isNew: !result.lastErrorObject?.updatedExisting };
  }

  async findByKey(key: string, session?: ClientSession): Promise<QueueJob | null> {
    const collection = await this.getCollection();
    const job = await collection.findOne({ key }, { session });
    return job ? queueJobSchema.parse(job) : null;
  }

  async findByKeys(keys: string[]): Promise<QueueJob[]> {
    const collection = await this.getCollection();
    const jobs = await collection.find({ key: { $in: keys } }).toArray();
    return jobs.map((job) => queueJobSchema.parse(job));
  }

  /** Stops counting at `limit`. */
  async countWaiting(limit: number, studentId?: string): Promise<number> {
    const collection = await this.getCollection();
    // A resume that is ready may wait a day for the AI limit. That must not stop the student's next upload.
    const ofStudent = studentId && { studentId, type: { $ne: "resume.review" }, stage: { $nin: AFTER_READY } };
    return collection.countDocuments({ state: "WAITING", ...ofStudent }, { limit });
  }

  /**
   * True when the same work waits and has not started. Writing to that job makes its start wait for
   * this transaction, so it can't begin without seeing what the transaction saves.
   */
  async isPlanned(type: string, payload: Record<string, string>, session: ClientSession): Promise<boolean> {
    const collection = await this.getCollection();
    const planned = { type, state: "WAITING" as const, stage: null, attempts: 0, payload };
    const { matchedCount } = await collection.updateOne(planned, { $currentDate: { updatedAt: true } }, { session });
    return matchedCount === 1;
  }

  /** True for one caller at a time, and only when the job waits or its runner stopped. */
  async takeRestart(key: string): Promise<boolean> {
    const collection = await this.getCollection();
    const isPast = (field: string) => ({ $expr: { $lte: [field, "$$NOW"] } });
    const pauseAgo = { $dateSubtract: { startDate: "$$NOW", unit: "millisecond", amount: RESTART_PAUSE_MS } };
    const result = await collection.updateOne(
      {
        key,
        $or: [
          { state: "WAITING", ...isPast("$runAfter") },
          { state: "RUNNING", ...isPast("$leaseUntil") },
        ],
        // null sorts before every date, so a job never restarted passes
        $expr: { $lte: ["$restartAskedAt", pauseAgo] },
      },
      [{ $set: { restartAskedAt: "$$NOW" } }],
    );
    return result.modifiedCount === 1;
  }

  /** For a retry button. The job continues after its last saved step. False if it had not failed. */
  async retryFailed(key: string, session?: ClientSession): Promise<boolean> {
    const collection = await this.getCollection();
    const fresh = { state: "WAITING", attempts: 0, error: null, finishedAt: null, restartAskedAt: null };
    const result = await collection.updateOne({ key, state: "FAILED" }, [{ $set: { ...fresh, runAfter: "$$NOW", updatedAt: "$$NOW" } }], { session });
    return result.modifiedCount === 1;
  }

  /** When the record the job works on is deleted. A runner that has the job loses it. */
  async remove(key: string, session?: ClientSession): Promise<void> {
    const collection = await this.getCollection();
    await collection.deleteOne({ key }, { session });
  }

  /** For deleting an account: these jobs hold the student's ID. */
  async removeUpdates(studentId: string): Promise<void> {
    const collection = await this.getCollection();
    await collection.deleteMany({ type: "matches.update", "payload.studentId": studentId });
  }
}

async function defaultCollection(): Promise<Collection<QueueJob>> {
  const db = await getDb();
  return db.collection<QueueJob>("jobQueue");
}

export const jobQueueRepository = new JobQueueRepository(defaultCollection);
