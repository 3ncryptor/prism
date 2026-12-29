import { randomUUID } from "node:crypto";
import type { Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import type { CountedEntry } from "@/lib/today/kpis";
import { shortlistEntrySchema, type ShortlistEntry } from "@/lib/schemas/shortlist";

type Changes = Partial<Pick<ShortlistEntry, "note" | "overrideReason">>;

export class ShortlistRepository {
  constructor(private readonly getCollection: () => Promise<Collection<ShortlistEntry>>) {}

  async list(jobId: string): Promise<ShortlistEntry[]> {
    const entries = await (await this.getCollection()).find({ jobId }).sort({ createdAt: 1 }).toArray();
    return entries.map((entry) => shortlistEntrySchema.parse(entry));
  }

  /** Every job one student was shortlisted for. */
  async listOfStudent(studentId: string): Promise<ShortlistEntry[]> {
    const entries = await (await this.getCollection()).find({ studentId }).toArray();
    return entries.map((entry) => shortlistEntrySchema.parse(entry));
  }

  /** Every entry of every job, with only what counting takes. */
  async listCounted(): Promise<CountedEntry[]> {
    const fields = { _id: 0, studentId: 1, jobId: 1, stage: 1, stoppedBy: 1, stageDates: 1, createdAt: 1, updatedAt: 1 };
    return (await this.getCollection()).find().project<CountedEntry>(fields).toArray();
  }

  async count(jobId: string): Promise<number> {
    return (await this.getCollection()).countDocuments({ jobId });
  }

  async find(jobId: string, studentId: string): Promise<ShortlistEntry | null> {
    const entry = await (await this.getCollection()).findOne({ jobId, studentId });
    return entry ? shortlistEntrySchema.parse(entry) : null;
  }

  /** Adds the student, or changes the entry that is there. Two officers together still make one entry. */
  async save(key: Pick<ShortlistEntry, "jobId" | "studentId">, changes: Changes, officerId: string): Promise<ShortlistEntry> {
    const now = new Date();
    const first = {
      _id: randomUUID(), note: "", overrideReason: null, stage: null, stoppedBy: null, stageDates: {}, addedBy: officerId, createdAt: now,
    };
    // MongoDB refuses a field that is both set and given a first value.
    const others = Object.fromEntries(Object.entries(first).filter(([name]) => !(name in changes)));
    const saved = await (await this.getCollection()).findOneAndUpdate(
      key,
      { $set: { ...changes, updatedAt: now }, $setOnInsert: others },
      { upsert: true, returnDocument: "after" },
    );
    return shortlistEntrySchema.parse(saved);
  }

  /** The removed entry's ID, or null when there was none. */
  async remove(jobId: string, studentId: string): Promise<string | null> {
    const removed = await (await this.getCollection()).findOneAndDelete({ jobId, studentId });
    return removed?._id ?? null;
  }

  /** Which of these students accepted an offer for another job. */
  async findPlacedElsewhere(jobId: string, studentIds: string[]): Promise<Set<string>> {
    const collection = await this.getCollection();
    return new Set(await collection.distinct("studentId", { studentId: { $in: studentIds }, stage: "ACCEPTED", jobId: { $ne: jobId } }));
  }

  /** For deleting an account. */
  async removeStudent(studentId: string): Promise<void> {
    await (await this.getCollection()).deleteMany({ studentId });
  }
}

export const shortlistRepository = new ShortlistRepository(async () => (await getDb()).collection<ShortlistEntry>("shortlists"));
