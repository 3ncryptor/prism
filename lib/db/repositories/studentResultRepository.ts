import type { Db } from "mongodb";
import { getDb } from "@/lib/db/client";
import { OWN_RESULT_FIELDS, ownResultSchema, type OwnResult } from "@/lib/schemas/studentResult";

export interface PublishedResult extends OwnResult {
  checklistVersion: number;
}

interface StoredRun {
  _id: string;
  jobId: string;
  checklistVersion: number;
  isPublished: boolean;
  createdAt: Date;
}

/** What a student may read of the matching runs. Every query holds the student's ID. */
export class StudentResultRepository {
  constructor(private readonly getDatabase: () => Promise<Db>) {}

  /** One result per job, from its newest published run. The newest job first. */
  async listPublished(studentId: string): Promise<PublishedResult[]> {
    const db = await this.getDatabase();
    const found = await db.collection("runResults").find({ studentId }, { projection: OWN_RESULT_FIELDS }).toArray();
    const results = found.map((result) => ownResultSchema.parse(result));
    const runs = await db
      .collection<StoredRun>("runs")
      .find({ _id: { $in: results.map(({ runId }) => runId) }, isPublished: true })
      .project<Pick<StoredRun, "_id" | "jobId" | "checklistVersion">>({ jobId: 1, checklistVersion: 1 })
      .sort({ createdAt: -1 })
      .toArray();

    const newest = runs.filter((run, index) => runs.findIndex(({ jobId }) => jobId === run.jobId) === index);
    return newest.flatMap(({ _id, checklistVersion }) => {
      const result = results.find(({ runId }) => runId === _id);
      return result ? [{ ...result, checklistVersion }] : [];
    });
  }

  /** Titles of the student's own entries, by ID. One that was deleted since is missing. */
  async findTitles(entryIds: string[], studentId: string): Promise<Map<string, string>> {
    const db = await this.getDatabase();
    const entries = await db
      .collection<{ _id: string; studentId: string; title: string; type: string }>("proofItems")
      .find({ _id: { $in: entryIds }, studentId, type: { $ne: "SKILL_LIST" } }, { projection: { title: 1 } })
      .toArray();
    return new Map(entries.map(({ _id, title }) => [_id, title]));
  }
}

export const studentResultRepository = new StudentResultRepository(getDb);
