import { randomUUID } from "node:crypto";
import type { ClientSession, Collection, Filter } from "mongodb";
import { getDb } from "@/lib/db/client";
import { checklistSchema, type Checklist } from "@/lib/schemas/checklist";

const SCHEMA_VERSION = 1;
const SWEEP_LIMIT = 20;

/** What the AI service adds, so that an older try of its job can't write over a newer one. */
interface StoredChecklist extends Checklist {
  writtenBy?: { job: string; claim: number };
}

type Content = Pick<Checklist, "items" | "rules">;

export class ChecklistRepository {
  constructor(private readonly getCollection: () => Promise<Collection<StoredChecklist>>) {}

  /** Version 1, still empty. The job "jd.draft" fills it. */
  async createFirst(jobId: string, session: ClientSession): Promise<void> {
    const now = new Date();
    const first: Checklist = {
      _id: randomUUID(),
      jobId,
      version: 1,
      revision: 0,
      isEdited: false,
      status: "DRAFT",
      items: [],
      rules: [],
      notCheckable: [],
      unfair: [],
      hasOrder: null,
      roleTags: [],
      jdText: "",
      source: "FORM",
      draftedBy: "NOBODY",
      notes: [],
      form: null,
      schemaVersion: SCHEMA_VERSION,
      approvedAt: null,
      approvedBy: null,
      createdAt: now,
      updatedAt: now,
    };
    await (await this.getCollection()).insertOne(first, { session });
  }

  async find(jobId: string, version: number, session?: ClientSession): Promise<Checklist | null> {
    const checklist = await (await this.getCollection()).findOne({ jobId, version }, { session });
    return checklist ? checklistSchema.parse(checklist) : null;
  }

  /** The newest version of each job. */
  async findCurrent(jobs: { _id: string; checklistVersion: number }[]): Promise<Checklist[]> {
    if (jobs.length === 0) return [];
    const newest: Filter<StoredChecklist>[] = jobs.map(({ _id, checklistVersion }) => ({ jobId: _id, version: checklistVersion }));
    const checklists = await (await this.getCollection()).find({ $or: newest }).toArray();
    return checklists.map((checklist) => checklistSchema.parse(checklist));
  }

  /** In any version, because an approved one is kept as the reason for its results. */
  async usesSkill(name: string, session: ClientSession): Promise<boolean> {
    const asks = { $or: [{ "items.skills": name }, { "items.acceptEquivalents": name }] };
    return (await (await this.getCollection()).findOne(asks, { projection: { _id: 1 }, session })) !== null;
  }

  /** Saves an officer's change. False when the draft changed since `seen` was read. */
  async saveDraft(seen: Checklist, content: Content, queueJobId: string | null, session: ClientSession): Promise<boolean> {
    return this.change(seen, { ...content, isEdited: true, ...lockFor(queueJobId) }, session);
  }

  /** The next version, as a draft. Throws a duplicate key error when it exists. */
  async createNext(approved: Checklist, content: Content, session: ClientSession): Promise<number> {
    const now = new Date();
    const next: Checklist = {
      ...approved,
      ...content,
      _id: randomUUID(),
      version: approved.version + 1,
      revision: 1,
      isEdited: true,
      status: "DRAFT",
      approvedAt: null,
      approvedBy: null,
      createdAt: now,
      updatedAt: now,
    };
    await (await this.getCollection()).insertOne(next, { session });
    return next.version;
  }

  /** From here on nothing changes this version. False when the draft changed since `seen` was read. */
  async approve(seen: Checklist, officerId: string, session: ClientSession): Promise<boolean> {
    return this.change(seen, { status: "APPROVED", approvedAt: new Date(), approvedBy: officerId }, session, 0);
  }

  /**
   * Before the draft job runs again. Raising the revision makes this and an officer's save at the
   * same moment collide in the database, so one of them sees the other.
   */
  async markRetried(seen: Checklist, session: ClientSession): Promise<boolean> {
    return this.change(seen, { notes: [] }, session);
  }

  private async change(seen: Checklist, values: Partial<StoredChecklist>, session: ClientSession, step = 1): Promise<boolean> {
    const result = await (await this.getCollection()).updateOne(
      { _id: seen._id, revision: seen.revision, status: "DRAFT" },
      { $set: { ...values, updatedAt: new Date() }, $inc: { revision: step } },
      { session },
    );
    return result.modifiedCount === 1;
  }

  /** IDs of jobs whose first draft nobody will write, because the queue has no job for it. */
  async findLost(jobKeyPrefix: string): Promise<string[]> {
    const lost = await (await this.getCollection())
      .aggregate<{ jobId: string }>([
        { $match: { version: 1, status: "DRAFT", isEdited: false, draftedBy: "NOBODY" } },
        { $set: { jobKey: { $concat: [jobKeyPrefix, "$jobId"] } } },
        { $lookup: { from: "jobQueue", localField: "jobKey", foreignField: "key", as: "queued" } },
        { $match: { queued: [] } },
        { $limit: SWEEP_LIMIT },
        { $project: { jobId: 1 } },
      ])
      .toArray();
    return lost.map(({ jobId }) => jobId);
  }
}

/** A runner that was given up for dead may still wake up. This claim is newer than any it can have. */
function lockFor(queueJobId: string | null): Pick<StoredChecklist, "writtenBy"> {
  return queueJobId ? { writtenBy: { job: queueJobId, claim: Number.MAX_SAFE_INTEGER } } : {};
}

export const checklistRepository = new ChecklistRepository(async () =>
  (await getDb()).collection<StoredChecklist>("checklists"),
);
