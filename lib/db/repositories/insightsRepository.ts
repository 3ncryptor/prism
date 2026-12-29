import type { Db, Document, Filter } from "mongodb";
import { z } from "zod";
import { BRANCHES } from "@/lib/config/branches";
import { getDb } from "@/lib/db/client";
import { endOfCampusDay, startOfCampusDay } from "@/lib/format/campusTime";
import { UNKNOWN_SEASON, type InsightFilter, type Season } from "@/lib/schemas/insights";
import type { StudentSkill } from "@/lib/insights/skillGaps";
import { checklistSchema } from "@/lib/schemas/checklist";
import { jobSchema, type Job } from "@/lib/schemas/job";
import { resumeRoleSchema } from "@/lib/schemas/resume";
import { GROUPS } from "@/lib/schemas/run";
import { itemMarkSchema, type ItemMark } from "@/lib/schemas/runResult";
import { shortlistEntrySchema, type ShortlistEntry } from "@/lib/schemas/shortlist";
import { OTHER_BRANCH } from "@/lib/schemas/studentList";

const studentSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  branch: z.string().nullish().transform((value) => value ?? null),
  cgpa: z.number().nullish().transform((value) => value ?? null),
  isAvailable: z.boolean(),
  roles: z.array(resumeRoleSchema),
});
export type StudentRecord = z.infer<typeof studentSchema>;

const runSchema = z.object({ id: z.string(), jobId: z.string(), checklistVersion: z.number(), usesAi: z.boolean() });
export type NewestRun = z.infer<typeof runSchema>;

const resultSchema = z.object({
  runId: z.string(), studentId: z.string(), group: z.enum(GROUPS), score: z.number().nullable(), position: z.number().nullable(),
});
export type ResultRecord = z.infer<typeof resultSchema>;

const checklistPartSchema = checklistSchema.pick({ jobId: true, version: true, items: true, rules: true });
export type ChecklistPart = z.infer<typeof checklistPartSchema>;

const marksSchema = z.object({ runId: z.string(), studentId: z.string(), marks: z.array(itemMarkSchema) });
export interface ResultKey {
  runId: string;
  studentId: string;
}

/** Reads a whole season in a few queries, with only the fields that figures need. It changes nothing. */
export class InsightsRepository {
  constructor(private readonly getDatabase: () => Promise<Db>) {}

  /** Students per year of graduation, the newest first. Those without a year come last. */
  async listSeasons(): Promise<{ season: Season; students: number }[]> {
    const found = await (await this.getDatabase())
      .collection("users")
      .aggregate<{ _id: number | null; students: number }>([
        { $match: { role: "STUDENT" } },
        { $group: { _id: { $ifNull: ["$facts.batch.value", null] }, students: { $sum: 1 } } },
        { $sort: { _id: -1 } },
      ])
      .toArray();
    return found.map(({ _id, students }) => ({ season: _id ?? UNKNOWN_SEASON, students }));
  }

  async listStudentIds(season: Season): Promise<string[]> {
    const ids = await (await this.getDatabase()).collection("users").distinct("_id", { role: "STUDENT", "facts.batch.value": season === UNKNOWN_SEASON ? null : season });
    return ids.map(String);
  }

  async listStudents(season: Season): Promise<StudentRecord[]> {
    const found = await (await this.getDatabase())
      .collection("users")
      .aggregate([
        // A missing year is found by null too.
        { $match: { role: "STUDENT", "facts.batch.value": season === UNKNOWN_SEASON ? null : season } },
        { $sort: { name: 1, _id: 1 } },
        {
          $project: {
            _id: 0, id: { $toString: "$_id" }, name: 1, email: 1, branch: "$facts.branch.value", cgpa: "$facts.cgpa.value",
            isAvailable: { $ne: ["$availableForPlacement", false] },
          },
        },
        {
          $lookup: {
            from: "resumes", localField: "id", foreignField: "studentId", as: "roles",
            pipeline: [{ $match: { isPublished: true } }, { $project: { _id: 0, role: 1 } }],
          },
        },
        { $set: { roles: { $setUnion: ["$roles.role", []] } } },
      ])
      .toArray();
    return z.array(studentSchema).parse(found);
  }

  async listJobs({ role, company, from, to }: Pick<InsightFilter, "role" | "company" | "from" | "to">): Promise<Job[]> {
    const uploaded = { ...(from && { $gte: startOfCampusDay(from) }), ...(to && { $lte: endOfCampusDay(to) }) };
    const filter: Filter<Job> = { ...(role && { role }), ...(company && { companyId: company }), ...((from || to) && { createdAt: uploaded }) };
    const jobs = await (await this.getDatabase()).collection<Job>("jobs").find(filter).sort({ createdAt: 1, _id: 1 }).toArray();
    return z.array(jobSchema).parse(jobs);
  }

  /** A run at work has only some of its results, so an earlier finished one counts until then. */
  async listNewestRuns(jobIds: string[]): Promise<NewestRun[]> {
    const found = await (await this.getDatabase())
      .collection("runs")
      .aggregate([
        { $match: { jobId: { $in: jobIds }, status: "DONE" } },
        { $project: { jobId: 1, createdAt: 1, checklistVersion: 1, usesAi: { $eq: ["$usesAi", true] } } },
        { $sort: { jobId: 1, createdAt: -1 } },
        { $group: { _id: "$jobId", run: { $first: "$$ROOT" } } },
        { $project: { _id: 0, id: "$run._id", jobId: "$_id", checklistVersion: "$run.checklistVersion", usesAi: "$run.usesAi" } },
      ])
      .toArray();
    return z.array(runSchema).parse(found);
  }

  async listChecklists(wanted: { jobId: string; version: number }[]): Promise<ChecklistPart[]> {
    if (wanted.length === 0) return [];
    const projection = { _id: 0, jobId: 1, version: 1, items: 1, rules: 1 };
    return z.array(checklistPartSchema).parse(await (await this.getDatabase()).collection("checklists").find({ $or: wanted }, { projection }).toArray());
  }

  async listResults(runIds: string[], studentIds: string[]): Promise<ResultRecord[]> {
    if (runIds.length === 0 || studentIds.length === 0) return [];
    const projection = { _id: 0, runId: 1, studentId: 1, group: 1, score: 1, position: 1 };
    const found = await (await this.getDatabase())
      .collection("runResults")
      .find({ runId: { $in: runIds }, studentId: { $in: studentIds } }, { projection, batchSize: 10_000 })
      .toArray();
    return z.array(resultSchema).parse(found);
  }

  async listEntries(studentIds: string[]): Promise<ShortlistEntry[]> {
    const found = await (await this.getDatabase()).collection("shortlists").find({ studentId: { $in: studentIds } }).sort({ createdAt: 1, _id: 1 }).toArray();
    return z.array(shortlistEntrySchema).parse(found);
  }

  /** The marks behind some results, by `keyOf`. */
  async findMarks(keys: ResultKey[]): Promise<Map<string, ItemMark[]>> {
    if (keys.length === 0) return new Map();
    const perRun = [...Map.groupBy(keys, ({ runId }) => runId)];
    const wanted = perRun.map(([runId, all]) => ({ runId, studentId: { $in: all.map(({ studentId }) => studentId) } }));
    const projection = { _id: 0, runId: 1, studentId: 1, marks: 1 };
    const found = await (await this.getDatabase()).collection("runResults").find({ $or: wanted }, { projection }).toArray();
    return new Map(z.array(marksSchema).parse(found).map((result) => [keyOf(result), result.marks]));
  }

  /** The best use of each skill in the resumes that students have in use. */
  async listSkills(studentIds: string[]): Promise<StudentSkill[]> {
    const isUse = (use: string) => ({ $max: { $eq: ["$skills.use", use] } });
    const found = await (await this.getDatabase())
      .collection("proofItems")
      .aggregate<{ _id: { studentId: string; skill: string }; isUsed: boolean; isListed: boolean }>([
        { $match: { studentId: { $in: studentIds }, isPublished: true } },
        { $project: { studentId: 1, "skills.name": 1, "skills.use": 1 } },
        { $unwind: "$skills" },
        { $group: { _id: { studentId: "$studentId", skill: "$skills.name" }, isUsed: isUse("USED"), isListed: isUse("LISTED") } },
      ])
      .toArray();
    return found.flatMap(({ _id, isUsed, isListed }) => (isUsed || isListed ? [{ ..._id, use: isUsed ? ("USED" as const) : ("LISTED" as const) }] : []));
  }

  /** Company names by ID. */
  async listCompanyNames(): Promise<Map<string, string>> {
    const found = await (await this.getDatabase()).collection<Document & { _id: string }>("companies").find({}, { projection: { name: 1 } }).toArray();
    return new Map(found.map(({ _id, name }) => [_id, String(name)]));
  }
}

export const keyOf = ({ runId, studentId }: ResultKey): string => `${runId} ${studentId}`;

/** Whether a student's branch is the one chosen. OTHER is a branch that Prism doesn't know. */
export const isInBranch = (branch: string | null, wanted: InsightFilter["branch"]): boolean =>
  wanted === undefined || (wanted === OTHER_BRANCH ? branch !== null && !Object.hasOwn(BRANCHES, branch) : branch === wanted);

export const insightsRepository = new InsightsRepository(getDb);
