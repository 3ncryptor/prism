import { randomUUID } from "node:crypto";
import type { ClientSession, Collection, Filter } from "mongodb";
import { getDb } from "@/lib/db/client";
import { assistantThreadSchema, type AssistantThread, type SavedTurn } from "@/lib/schemas/assistant";

/** Older turns are dropped, so one record can't grow without end. The AI service reads the last 16. */
const MAX_TURNS = 100;

type ThreadKey = Pick<AssistantThread, "jobId" | "officerId">;

/** Conversations with the assistant. The AI service only reads them. */
export class AssistantThreadRepository {
  constructor(private readonly getCollection: () => Promise<Collection<AssistantThread>>) {}

  /** The officer's last conversation about this job, with its newest turns. */
  async findLatest({ jobId, officerId }: ThreadKey, turns: number): Promise<AssistantThread | null> {
    const found = await (await this.getCollection()).findOne(
      { jobId, officerId, "turns.0": { $exists: true } },
      { projection: { _id: 1, jobId: 1, officerId: 1, createdAt: 1, updatedAt: 1, turns: { $slice: -turns } }, sort: { updatedAt: -1 } },
    );
    return found && assistantThreadSchema.parse(found);
  }

  /** Adds to the officer's own thread, or begins one. Returns its ID. */
  async addTurn({ jobId, officerId }: ThreadKey, threadId: string | undefined, turn: SavedTurn): Promise<string> {
    const threads = await this.getCollection();
    const now = new Date();
    if (threadId) {
      const { matchedCount } = await threads.updateOne(
        { _id: threadId, jobId, officerId },
        { $push: { turns: { $each: [turn], $slice: -MAX_TURNS } }, $set: { updatedAt: now } },
      );
      if (matchedCount === 1) return threadId;
    }
    const _id = randomUUID();
    await threads.insertOne({ _id, jobId, officerId, turns: [turn], createdAt: now, updatedAt: now });
    return _id;
  }

  async removeTurn(threadId: string, turnId: string): Promise<void> {
    await (await this.getCollection()).updateOne({ _id: threadId }, { $pull: { turns: { id: turnId } } });
  }

  /** An answer can repeat words of a resume, so it goes when the resume goes. */
  async removeOfResume(resumeId: string, session?: ClientSession): Promise<void> {
    await this.removeTurns({ "turns.proof.resumeId": resumeId }, { proof: { $elemMatch: { resumeId } } }, session);
  }

  /** For deleting a student's account. */
  async removeOfStudent(studentId: string): Promise<void> {
    await this.removeTurns({ "turns.students.studentId": studentId }, { students: { $elemMatch: { studentId } } });
  }

  /** For deleting an officer's account. */
  async removeOfOfficer(officerId: string): Promise<void> {
    await (await this.getCollection()).deleteMany({ officerId });
  }

  private async removeTurns(threads: Filter<AssistantThread>, turns: object, session?: ClientSession): Promise<void> {
    await (await this.getCollection()).updateMany(threads, { $pull: { turns } }, { session });
  }
}

export const assistantThreadRepository = new AssistantThreadRepository(async () =>
  (await getDb()).collection<AssistantThread>("assistantThreads"),
);
