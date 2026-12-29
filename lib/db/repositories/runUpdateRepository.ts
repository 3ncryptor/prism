import type { ClientSession, Db } from "mongodb";
import { getDb } from "@/lib/db/client";
import { waitingResultSchema, type WaitingResult } from "@/lib/schemas/runResult";

/** Results that came after a run was published. ai/prism/store/runs.py writes them and moves them into the run. */
export class RunUpdateRepository {
  constructor(private readonly getDatabase: () => Promise<Db>) {}

  /** The one that waits longest first. */
  async list(runId: string): Promise<WaitingResult[]> {
    const found = await (await this.getDatabase())
      .collection("runUpdates")
      .find({ runId }, { projection: { "resumes.marks": 0 }, sort: { updatedAt: 1, studentId: 1 } })
      .toArray();
    return found.map((result) => waitingResultSchema.parse(result));
  }

  /** How many wait in each run, how many of them are Strong, and since when. */
  async countByRun(): Promise<{ runId: string; count: number; strong: number; since: Date }[]> {
    const strong = { $sum: { $cond: [{ $eq: ["$group", "STRONG"] }, 1, 0] } };
    return (await this.getDatabase())
      .collection("runUpdates")
      .aggregate<{ runId: string; count: number; strong: number; since: Date }>([
        { $group: { _id: "$runId", count: { $sum: 1 }, strong, since: { $min: "$updatedAt" } } },
        { $project: { _id: 0, runId: "$_id", count: 1, strong: 1, since: 1 } },
      ])
      .toArray();
  }

  /** For a student whose resumes in use changed: a result made from the earlier ones must not join a run. */
  async removeStudent(studentId: string, session: ClientSession): Promise<number> {
    const db = await this.getDatabase();
    const updates = db.collection<{ runId: string }>("runUpdates");
    const found = await updates.find({ studentId }, { projection: { runId: 1 }, session }).toArray();
    if (found.length === 0) return 0;
    await updates.deleteMany({ _id: { $in: found.map(({ _id }) => _id) } }, { session });
    // One result per run and student.
    const runIds = found.map(({ runId }) => runId);
    await db.collection<{ _id: string }>("runs").updateMany({ _id: { $in: runIds } }, { $inc: { newResults: -1 } }, { session });
    return found.length;
  }
}

export const runUpdateRepository = new RunUpdateRepository(getDb);
