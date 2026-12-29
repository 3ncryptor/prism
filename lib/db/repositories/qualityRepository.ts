import type { Db } from "mongodb";
import { getDb } from "@/lib/db/client";
import type { QueueJob } from "@/lib/schemas/queueJob";
import { UNFINISHED } from "@/lib/schemas/resume";

/** The same trouble, counted. */
export interface Trouble {
  /** What was being done: a job type such as `jd.draft`, or the role of an AI call. */
  at: string;
  code: string;
  count: number;
  lastSeen: Date;
}

/** Counts how the system itself does. It reads no names and no text of documents. */
export class QualityRepository {
  constructor(private readonly getDatabase: () => Promise<Db>) {}

  /** Resumes that could not be read. */
  async countFailedResumes(since: Date): Promise<Trouble[]> {
    return this.count("resumes", { status: "FAILED", updatedAt: { $gte: since } }, { at: "resume.read", code: "$error.code", time: "$updatedAt" });
  }

  /** Background work that was given up. Resumes say more about themselves. */
  async countFailedJobs(since: Date): Promise<Trouble[]> {
    const failed = { state: "FAILED", type: { $ne: "resume.read" }, updatedAt: { $gte: since } };
    return this.count("jobQueue", failed, { at: "$type", code: "$error.code", time: "$updatedAt" });
  }

  /** AI requests without a usable answer. */
  async countFailedCalls(since: Date): Promise<Trouble[]> {
    const failed = { createdAt: { $gte: since }, result: { $nin: ["ok", "cancelled"] } };
    return this.count("aiCalls", failed, { at: "$role", code: "$result", time: "$createdAt" });
  }

  /** Uploads nobody has read yet. */
  async countUnread(): Promise<{ count: number; oldest: Date | null }> {
    const [found] = await (await this.getDatabase())
      .collection("resumes")
      .aggregate<{ count: number; oldest: Date }>([
        { $match: { status: { $in: [...UNFINISHED] } } },
        { $group: { _id: null, count: { $sum: 1 }, oldest: { $min: "$createdAt" } } },
      ])
      .toArray();
    return { count: found?.count ?? 0, oldest: found?.oldest ?? null };
  }

  /** Resumes in use that AI has not read yet. Until then they are matched by code alone. */
  async countWaitingForAi(): Promise<number> {
    const [found] = await (await this.getDatabase())
      .collection("resumes")
      .aggregate<{ count: number }>([
        { $match: { isPublished: true, activeVersionId: { $ne: null } } },
        { $lookup: { from: "resumeVersions", localField: "activeVersionId", foreignField: "_id", pipeline: [{ $project: { aiReading: 1 } }], as: "version" } },
        { $match: { "version.0": { $exists: true }, "version.0.aiReading": null } },
        { $count: "count" },
      ])
      .toArray();
    return found?.count ?? 0;
  }

  /** The work that waits for AI, if any. All of it waits for the same limit. */
  async findPausedReading(): Promise<Pick<QueueJob, "state" | "waitReason" | "runAfter"> | null> {
    const waiting = { state: "WAITING" as const, type: { $in: ["resume.read", "run.match"] }, waitReason: { $ne: null } };
    return (await this.getDatabase())
      .collection<QueueJob>("jobQueue")
      .findOne(waiting, { projection: { _id: 0, state: 1, waitReason: 1, runAfter: 1 }, sort: { runAfter: 1 } });
  }

  /** How long finished runs took, in seconds. */
  async listRunTimes(since: Date): Promise<number[]> {
    const runs = await (await this.getDatabase())
      .collection("runs")
      .find({ status: "DONE", finishedAt: { $gte: since } })
      .project<{ createdAt: Date; finishedAt: Date }>({ createdAt: 1, finishedAt: 1 })
      .toArray();
    return runs.map(({ createdAt, finishedAt }) => (finishedAt.getTime() - createdAt.getTime()) / 1000);
  }

  /** Documents and indexes, in bytes. */
  async measureStorage(): Promise<number> {
    const { dataSize, indexSize } = await (await this.getDatabase()).stats();
    return dataSize + indexSize;
  }

  private async count(collection: string, match: object, { at, code, time }: Record<"at" | "code" | "time", string>): Promise<Trouble[]> {
    const name = at.startsWith("$") ? at : { $literal: at };
    return (await this.getDatabase())
      .collection(collection)
      .aggregate<Trouble>([
        { $match: match },
        { $group: { _id: { at: name, code: { $ifNull: [code, "UNKNOWN"] } }, count: { $sum: 1 }, lastSeen: { $max: time } } },
        { $project: { _id: 0, at: "$_id.at", code: "$_id.code", count: 1, lastSeen: 1 } },
      ])
      .toArray();
  }
}

export const qualityRepository = new QualityRepository(getDb);
