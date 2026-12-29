import { ObjectId, type Db, type Document } from "mongodb";
import { getDb } from "@/lib/db/client";
import { BRANCHES } from "@/lib/config/branches";
import { listedStudentSchema, OTHER_BRANCH, STUDENT_VIEWS, type ListedStudent, type StudentFilter, type StudentView } from "@/lib/schemas/studentList";

/** Sorts "asha" beside "Asha". */
const COLLATION = { locale: "en", strength: 2 } as const;

const IN_VIEW: Record<StudentView, Document> = {
  ALL: {},
  PLACED: { status: "PLACED" },
  IN_PROCESS: { status: "IN_PROCESS" },
  NOT_PLACED: { status: "NOT_PLACED" },
  // As the KPI counts them: someone placed elsewhere, or not looking, needs no shortlist.
  NOT_SHORTLISTED: { shortlisted: 0, status: { $ne: "PLACED" }, availableForPlacement: { $ne: false } },
  NO_RESUME: { resumes: [] },
};

/** An entry that was sent, has no accepted offer and was not stopped. */
const IS_IN_PROCESS = {
  $and: [{ $in: ["$$entry.stage", ["SENT", "INTERVIEWED", "OFFER"]] }, { $eq: [{ $ifNull: ["$$entry.stoppedBy", null] }, null] }],
};
/** The same answer as `statusOf` in lib/services/placementService.ts. */
const STATUS = {
  $switch: {
    branches: [
      { case: { $or: [{ $ne: ["$placements", []] }, { $in: ["ACCEPTED", "$entries.stage"] }] }, then: "PLACED" },
      { case: { $anyElementTrue: [{ $map: { input: "$entries", as: "entry", in: IS_IN_PROCESS } }] }, then: "IN_PROCESS" },
    ],
    default: "NOT_PLACED",
  },
};

export interface StudentPage {
  students: ListedStudent[];
  /** Students per ready-made filter, with the other filters applied. */
  counts: Record<StudentView, number>;
}

/** Reads students with their resumes in use, for officers. */
export class StudentListRepository {
  constructor(private readonly getDatabase: () => Promise<Db>) {}

  /** By name. Null when the student named by `after` was deleted, because then the place is lost. */
  async list(filter: StudentFilter, limit: number, after?: string): Promise<StudentPage | null> {
    const db = await this.getDatabase();
    const last = after ? await db.collection("users").findOne({ _id: new ObjectId(after) }, { projection: { name: 1 } }) : null;
    if (after && !last) return null;
    const isLater = last ? { $or: [{ name: { $gt: last.name } }, { name: last.name, _id: { $gt: last._id } }] } : {};

    const [found] = await db
      .collection("users")
      .aggregate(
        [
          ...(await this.matching(db, filter)),
          {
            $facet: {
              students: [
                { $match: { $and: [IN_VIEW[filter.view], isLater] } },
                { $sort: { name: 1, _id: 1 } },
                { $limit: limit },
                { $set: { cgpa: "$facts.cgpa.value", branch: "$facts.branch.value", batch: "$facts.batch.value" } },
              ],
              ...Object.fromEntries(Object.entries(IN_VIEW).map(([view, match]) => [view, [{ $match: match }, { $count: "count" }]])),
            },
          },
        ],
        { collation: COLLATION },
      )
      .toArray();
    const count = (view: StudentView): number => found[view][0]?.count ?? 0;
    return {
      students: found.students.map((student: unknown) => listedStudentSchema.parse(student)),
      counts: Object.fromEntries(STUDENT_VIEWS.map((view) => [view, count(view)])) as Record<StudentView, number>,
    };
  }

  /** Until the first shortlist exists, "never shortlisted" would only be true of everyone. */
  async hasShortlists(): Promise<boolean> {
    return (await (await this.getDatabase()).collection("shortlists").findOne({}, { projection: { _id: 1 } })) !== null;
  }

  private async matching(db: Db, { q, role, skill, branch, minCgpa, maxCgpa }: StudentFilter): Promise<Document[]> {
    const withSkill = skill && (await db.collection("proofItems").distinct("studentId", { isPublished: true, "skills.name": skill }));
    const cgpa = { ...(minCgpa !== undefined && { $gte: minCgpa }), ...(maxCgpa !== undefined && { $lte: maxCgpa }) };
    return [
      {
        $match: {
          role: "STUDENT",
          ...(q && { name: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }),
          ...(withSkill && { _id: { $in: withSkill.map((id) => new ObjectId(id)) } }),
          ...(branch && { "facts.branch.value": branch === OTHER_BRANCH ? { $nin: [...Object.keys(BRANCHES), null] } : branch }),
          ...(Object.keys(cgpa).length > 0 && { "facts.cgpa.value": cgpa }),
        },
      },
      { $project: { name: 1, email: 1, facts: 1, availableForPlacement: 1, id: { $toString: "$_id" } } },
      {
        $lookup: {
          from: "resumes",
          localField: "id",
          foreignField: "studentId",
          pipeline: [{ $match: { isPublished: true } }, { $project: { role: 1, suggestedRoles: 1, activeVersionId: 1, createdAt: 1 } }],
          as: "resumes",
        },
      },
      ...(role ? [{ $match: { $or: [{ "resumes.role": role }, { "resumes.suggestedRoles": role }] } }] : []),
      { $lookup: { from: "shortlists", localField: "id", foreignField: "studentId", as: "entries" } },
      { $lookup: { from: "placements", localField: "id", foreignField: "studentId", as: "placements" } },
      { $set: { shortlisted: { $size: "$entries" }, status: STATUS } },
      { $unset: ["entries", "placements"] },
    ];
  }
}

export const studentListRepository = new StudentListRepository(getDb);
