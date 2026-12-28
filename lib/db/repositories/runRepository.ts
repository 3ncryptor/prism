import type { ClientSession, Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import { ACTIVE_STATUSES, runSchema, type Run } from "@/lib/schemas/run";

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
