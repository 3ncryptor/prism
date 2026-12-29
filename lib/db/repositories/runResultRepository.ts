import type { Db } from "mongodb";
import { getDb } from "@/lib/db/client";
import type { CountedResult } from "@/lib/results/losses";
import type { Group } from "@/lib/schemas/run";
import { proofEntrySchema, runResultSchema, type ProofEntry, type RunResult } from "@/lib/schemas/runResult";

// By place once the run is done. Until then nobody has one, so the best score so far comes first.
const BEST_FIRST = { position: 1, score: -1, fit: -1, studentId: 1 } as const;
// The marks of the resumes that were not chosen, which no screen shows.
const HIDDEN = { "resumes.marks": 0 };

/** As much of a result in Needs a look as it takes to say why it is there. */
export type ResultToLookAt = Pick<RunResult, "runId" | "studentId" | "versionId" | "rules" | "notes">;

/** Reads what the AI service writes. Nothing here changes a result. */
export class RunResultRepository {
  constructor(private readonly getDatabase: () => Promise<Db>) {}

  private async results() {
    return (await this.getDatabase()).collection<RunResult>("runResults");
  }

  async countGroups(runId: string): Promise<Partial<Record<Group, number>>> {
    const counts = await (await this.results())
      .aggregate<{ _id: Group; count: number }>([{ $match: { runId } }, { $group: { _id: "$group", count: { $sum: 1 } } }])
      .toArray();
    return Object.fromEntries(counts.map(({ _id, count }) => [_id, count]));
  }

  /** The group of every student of a run. */
  async listGroups(runId: string): Promise<Map<string, Group>> {
    const found = await (await this.results()).find({ runId }, { projection: { studentId: 1, group: 1 } }).toArray();
    return new Map(found.map(({ studentId, group }) => [studentId, group]));
  }

  /** Student IDs, best first. */
  async listGroup(runId: string, group: Group): Promise<string[]> {
    const found = await (await this.results())
      .find({ runId, group }, { projection: { studentId: 1 }, sort: BEST_FIRST })
      .toArray();
    return found.map(({ studentId }) => studentId);
  }

  /** Everyone in the run, with only what counting takes. */
  async listCounted(runId: string): Promise<CountedResult[]> {
    const fields = { _id: 0, studentId: 1, group: 1, rules: 1, marks: 1 };
    return (await this.results()).find({ runId }).project<CountedResult>(fields).toArray();
  }

  /** Students whom the rules of at least one of these runs let in. */
  async listEligible(runIds: string[]): Promise<string[]> {
    return (await this.results()).distinct("studentId", { runId: { $in: runIds }, group: { $ne: "NOT_ELIGIBLE" } });
  }

  /** Every result of one student. */
  async listOfStudent(studentId: string): Promise<RunResult[]> {
    const found = await (await this.results()).find({ studentId }, { projection: HIDDEN }).toArray();
    return found.map((result) => runResultSchema.parse(result));
  }

  /** Everyone in Needs a look, of several runs together. */
  async listToLookAt(runIds: string[]): Promise<ResultToLookAt[]> {
    if (runIds.length === 0) return [];
    const fields = { _id: 0, runId: 1, studentId: 1, versionId: 1, rules: 1, notes: 1 };
    return (await this.results())
      .find({ runId: { $in: runIds }, group: "NEEDS_LOOK" })
      .project<ResultToLookAt>(fields)
      .toArray();
  }

  /** In the order of `studentIds`. Whoever has no result is left out. */
  async findMany(runId: string, studentIds: string[]): Promise<RunResult[]> {
    const found = await (await this.results()).find({ runId, studentId: { $in: studentIds } }, { projection: HIDDEN }).toArray();
    const resultOf = new Map(found.map((result) => [result.studentId, runResultSchema.parse(result)]));
    return studentIds.flatMap((id) => resultOf.get(id) ?? []);
  }

  async find(runId: string, studentId: string): Promise<RunResult | null> {
    return (await this.findMany(runId, [studentId]))[0] ?? null;
  }

  /** The entries behind quotes, by ID. An entry is gone when its student deleted the resume. */
  async findProof(ids: string[]): Promise<Map<string, ProofEntry>> {
    const entries = await (await this.getDatabase())
      .collection<ProofEntry>("proofItems")
      .find({ _id: { $in: ids } }, { projection: { type: 1, title: 1, text: 1, skills: 1 } })
      .toArray();
    return new Map(entries.map((entry) => [entry._id, proofEntrySchema.parse(entry)]));
  }
}

export const runResultRepository = new RunResultRepository(getDb);
