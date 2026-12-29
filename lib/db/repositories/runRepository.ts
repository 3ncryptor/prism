import type { ClientSession, Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import { ACTIVE_STATUSES, runSchema, type Run } from "@/lib/schemas/run";
import { viewSettingsSchema, type ViewSettings } from "@/lib/schemas/runResult";

/** Only what this repository asks for. The full record is in ai/prism/models/run_record.py. */
interface StoredResult {
  runId: string;
  studentId: string;
  resumes: { state: string }[];
}

const isActive = { status: { $in: [...ACTIVE_STATUSES] } };
// Long lists for the AI service, and facts about students.
const HIDDEN = { applicants: 0, readQueue: 0, proofQueue: 0, settings: 0, addedSkills: 0 };

export class RunRepository {
  constructor(
    private readonly getRuns: () => Promise<Collection<Run>>,
    private readonly getResults: () => Promise<Collection<StoredResult>>,
    /** Newer results of published runs. ai/prism/store/runs.py writes them. */
    private readonly getUpdates: () => Promise<Collection<StoredResult>>,
  ) {}

  /** Throws a duplicate key error while another run of this job is at work. */
  async create(run: Pick<Run, "_id" | "jobId" | "checklistVersion" | "createdBy">, session: ClientSession): Promise<void> {
    const now = new Date();
    await (await this.getRuns()).insertOne({ ...run, status: "WAITING", isPublished: false, createdAt: now }, { session });
  }

  async findById(id: string): Promise<Run | null> {
    return parse(await (await this.getRuns()).findOne({ _id: id }, { projection: HIDDEN }));
  }

  async findActive(jobId: string): Promise<Run | null> {
    return parse(await (await this.getRuns()).findOne({ jobId, ...isActive }, { projection: HIDDEN }));
  }

  async findLatest(jobId: string): Promise<Run | null> {
    return parse(await (await this.getRuns()).findOne({ jobId }, { projection: HIDDEN, sort: { createdAt: -1 } }));
  }

  /** The newest run that has results, or soon will. A run that failed or only waits must not hide an earlier one. */
  async findShown(jobId: string): Promise<Run | null> {
    const filter = { jobId, status: { $in: ["RUNNING" as const, "DONE" as const] } };
    return parse(await (await this.getRuns()).findOne(filter, { projection: HIDDEN, sort: { createdAt: -1 } }));
  }

  /** The newest run of each job, or the newest with one of these statuses. */
  async findNewest(jobIds: string[], statuses?: Run["status"][]): Promise<Run[]> {
    if (jobIds.length === 0) return [];
    const found = await (await this.getRuns())
      .aggregate<Run>([
        { $match: { jobId: { $in: jobIds }, ...(statuses && { status: { $in: statuses } }) } },
        { $project: HIDDEN },
        { $sort: { jobId: 1, createdAt: -1 } },
        { $group: { _id: "$jobId", run: { $first: "$$ROOT" } } },
        { $replaceRoot: { newRoot: "$run" } },
      ])
      .toArray();
    return found.map((run) => runSchema.parse(run));
  }

  async findDone(ids: string[]): Promise<Run[]> {
    const found = await (await this.getRuns()).find({ _id: { $in: ids }, status: "DONE" }, { projection: HIDDEN }).toArray();
    return found.map((run) => runSchema.parse(run));
  }

  /** The run whose results students can see. */
  async findPublishedId(jobId: string): Promise<string | null> {
    const run = await (await this.getRuns()).findOne({ jobId, isPublished: true }, { projection: { _id: 1 } });
    return run?._id ?? null;
  }

  /** The numbers this run was made with, which may have changed since. Null until the run has begun. */
  async findSettings(id: string): Promise<ViewSettings | null> {
    const run = await (await this.getRuns()).findOne<{ settings?: unknown }>({ _id: id }, { projection: { settings: 1 } });
    return run?.settings ? viewSettingsSchema.parse(run.settings) : null;
  }

  /** The same for several runs, by run. */
  async findManySettings(ids: string[]): Promise<Map<string, ViewSettings>> {
    const found = await (await this.getRuns())
      .find({ _id: { $in: ids } })
      .project<{ _id: string; settings?: unknown }>({ settings: 1 })
      .toArray();
    return new Map(found.flatMap(({ _id, settings }) => (settings ? [[_id, viewSettingsSchema.parse(settings)] as const] : [])));
  }

  /** Shows or hides a finished run. Showing one hides the job's other one. False when it isn't finished. */
  async setPublished({ _id, jobId }: Pick<Run, "_id" | "jobId">, isPublished: boolean, session: ClientSession): Promise<boolean> {
    const runs = await this.getRuns();
    if (isPublished) {
      await runs.updateMany({ jobId, isPublished: true, _id: { $ne: _id } }, { $set: { isPublished: false } }, { session });
    }
    const { matchedCount } = await runs.updateOne({ _id, status: "DONE" }, { $set: { isPublished } }, { session });
    return matchedCount === 1;
  }

  /** For a run whose work ended without being able to say so itself. */
  async fail(id: string, error: NonNullable<Run["error"]>): Promise<void> {
    await (await this.getRuns()).updateOne({ _id: id, ...isActive }, { $set: { status: "FAILED", error, finishedAt: new Date() } });
  }

  /** Resumes by whether AI has read them. Counted from the results, so a repeated step can't inflate it. */
  async countResumes(id: string): Promise<Record<string, number>> {
    const counts = await (await this.getResults())
      .aggregate<{ _id: string; count: number }>([
        { $match: { runId: id } },
        { $unwind: "$resumes" },
        { $group: { _id: "$resumes.state", count: { $sum: 1 } } },
      ])
      .toArray();
    return Object.fromEntries(counts.map(({ _id, count }) => [_id, count]));
  }

  /** For deleting an account. A run at work counts its students at the end, so it must expect one less. */
  async removeStudent(studentId: string): Promise<void> {
    const results = await this.getResults();
    const runs = await this.getRuns();
    const updates = await this.getUpdates();
    for (const { runId } of await updates.find({ studentId }).toArray()) {
      const { deletedCount } = await updates.deleteOne({ runId, studentId });
      if (deletedCount === 1) await runs.updateOne({ _id: runId }, { $inc: { newResults: -1 } });
    }
    for (const { runId } of await results.find({ studentId }).toArray()) {
      const { deletedCount } = await results.deleteOne({ runId, studentId });
      if (deletedCount === 1) await runs.updateOne({ _id: runId, ...isActive }, { $inc: { students: -1 } });
    }
  }
}

const parse = (run: Run | null) => (run ? runSchema.parse(run) : null);

export const runRepository = new RunRepository(
  async () => (await getDb()).collection<Run>("runs"),
  async () => (await getDb()).collection<StoredResult>("runResults"),
  async () => (await getDb()).collection<StoredResult>("runUpdates"),
);
