import { randomUUID } from "node:crypto";
import type { Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import type { Run } from "@/lib/schemas/run";
import { settlementSchema, type Settlement } from "@/lib/schemas/settlement";

export type SettlementKey = Pick<Settlement, "jobId" | "studentId" | "checklistVersion" | "versionId">;
type RunKey = Pick<Run, "jobId" | "checklistVersion">;

export class SettlementRepository {
  constructor(private readonly getCollection: () => Promise<Collection<Settlement>>) {}

  /** Everything decided for the jobs and checklist versions of these runs. */
  async list(runs: RunKey[], studentIds?: string[]): Promise<Settlement[]> {
    if (runs.length === 0) return [];
    const ofRuns = { $or: runs.map(({ jobId, checklistVersion }) => ({ jobId, checklistVersion })) };
    const filter = { ...ofRuns, ...(studentIds && { studentId: { $in: studentIds } }) };
    const found = await (await this.getCollection()).find(filter).toArray();
    return found.map((settlement) => settlementSchema.parse(settlement));
  }

  /** A second answer replaces the first. Two officers together still make one record. */
  async save(key: SettlementKey, answer: Pick<Settlement, "decision" | "reason">, officerId: string): Promise<Settlement> {
    const now = new Date();
    const saved = await (await this.getCollection()).findOneAndUpdate(
      key,
      { $set: { ...answer, decidedBy: officerId, updatedAt: now }, $setOnInsert: { _id: randomUUID(), createdAt: now } },
      { upsert: true, returnDocument: "after" },
    );
    return settlementSchema.parse(saved);
  }

  /** The removed record's ID, or null when there was none. */
  async remove(key: SettlementKey): Promise<string | null> {
    const removed = await (await this.getCollection()).findOneAndDelete(key);
    return removed?._id ?? null;
  }

  /** For deleting an account. */
  async removeStudent(studentId: string): Promise<void> {
    await (await this.getCollection()).deleteMany({ studentId });
  }
}

export const settlementRepository = new SettlementRepository(async () => (await getDb()).collection<Settlement>("settlements"));
