import { randomUUID } from "node:crypto";
import { MongoServerError, type ClientSession, type Db } from "mongodb";
import { getDb } from "@/lib/db/client";
import {
  proofItemsSchema,
  resumeReviewSchema,
  resumeSchema,
  UNFINISHED,
  type ProofItem,
  type ReportInput,
  type Resume,
  type ResumeError,
  type ResumeReview,
  type ResumeRole,
} from "@/lib/schemas/resume";

const DUPLICATE_KEY = 11000;
const SWEEP_LIMIT = 20;

export interface NewResume {
  id: string;
  studentId: string;
  role: ResumeRole;
  fileId: string;
  fileName: string;
  contentHash: string;
}

/** A resume that says it is being read, although its job is missing (`jobError` is null) or has failed. */
export interface StuckResume {
  resume: Resume;
  jobError: { code: string; message: string } | null;
}

export class SameResumeError extends Error {
  override name = "SameResumeError";
}

/** Every method a student reaches takes `studentId` and puts it in the query. */
export class ResumeRepository {
  constructor(private readonly getDatabase: () => Promise<Db>) {}

  private async resumes() {
    return (await this.getDatabase()).collection<Resume>("resumes");
  }

  /** Throws SameResumeError when the student already has this file for this role. */
  async create(input: NewResume, session: ClientSession): Promise<Resume> {
    const { id, ...fields } = input;
    const now = new Date();
    const resume: Resume = {
      _id: id,
      ...fields,
      status: "UPLOADED",
      error: null,
      isPublished: false,
      activeVersionId: null,
      needsCheck: false,
      hasHiddenText: false,
      suggestedRoles: [],
      createdAt: now,
      updatedAt: now,
    };
    try {
      await (await this.resumes()).insertOne(resume, { session });
    } catch (error) {
      if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) throw new SameResumeError();
      throw error;
    }
    return resume;
  }

  async findOwn(id: string, studentId: string, session?: ClientSession): Promise<Resume | null> {
    const resume = await (await this.resumes()).findOne({ _id: id, studentId }, { session });
    return resume ? resumeSchema.parse(resume) : null;
  }

  /** For officers, who may open only a resume that its student has in use. */
  async findInUse(id: string): Promise<Resume | null> {
    const resume = await (await this.resumes()).findOne({ _id: id, isPublished: true });
    return resume ? resumeSchema.parse(resume) : null;
  }

  async findSame(studentId: string, role: ResumeRole, contentHash: string): Promise<Resume | null> {
    const resume = await (await this.resumes()).findOne({ studentId, role, contentHash });
    return resume ? resumeSchema.parse(resume) : null;
  }

  /** Newest first. */
  async listOwn(studentId: string): Promise<Resume[]> {
    const resumes = await (await this.resumes()).find({ studentId }).sort({ createdAt: -1 }).toArray();
    return resumes.map((resume) => resumeSchema.parse(resume));
  }

  /** In the order they have on the page. */
  async findItems(versionIds: string[]): Promise<ProofItem[]> {
    const db = await this.getDatabase();
    const fields = Object.fromEntries(Object.keys(proofItemsSchema.element.shape).map((name) => [name, 1]));
    const items = await db
      .collection("proofItems")
      .find({ resumeVersionId: { $in: versionIds } }, { projection: fields })
      .sort({ position: 1 })
      .toArray();
    return proofItemsSchema.parse(items);
  }

  async findReviews(versionIds: string[]): Promise<Map<string, ResumeReview>> {
    const versions = await (
      await this.getDatabase()
    )
      .collection<{ _id: string; review?: unknown }>("resumeVersions")
      .find({ _id: { $in: versionIds }, review: { $exists: true } }, { projection: { review: 1 } })
      .toArray();
    return new Map(versions.map(({ _id, review }) => [_id, resumeReviewSchema.parse(review)]));
  }

  /** Shows or hides a resume with its entries. Publishing hides the student's other resume for that role. */
  async setPublished(resume: Resume, isPublished: boolean, session: ClientSession): Promise<void> {
    const db = await this.getDatabase();
    const resumes = await this.resumes();
    const { _id: id, studentId, role } = resume;
    const hide = async (ids: string[]) => {
      await resumes.updateMany({ _id: { $in: ids } }, { $set: { isPublished: false, updatedAt: new Date() } }, { session });
      await db.collection("proofItems").updateMany({ resumeId: { $in: ids } }, { $set: { isPublished: false } }, { session });
    };
    if (!isPublished) return hide([id]);

    const others = await resumes
      .find({ studentId, role, isPublished: true, _id: { $ne: id } }, { session })
      .map((other) => other._id)
      .toArray();
    await hide(others);
    await resumes.updateOne({ _id: id }, { $set: { isPublished: true, updatedAt: new Date() } }, { session });
    await db.collection("proofItems").updateMany({ resumeVersionId: resume.activeVersionId }, { $set: { isPublished: true } }, { session });
  }

  /** False if it had not failed. */
  async markWaiting(id: string, studentId: string, session: ClientSession): Promise<boolean> {
    const result = await (
      await this.resumes()
    ).updateOne({ _id: id, studentId, status: "FAILED" }, { $set: { status: "UPLOADED", error: null, updatedAt: new Date() } }, { session });
    return result.modifiedCount === 1;
  }

  /** The record and everything made from it. The file and the job are removed by the caller. */
  async remove(id: string, studentId: string, session: ClientSession): Promise<void> {
    const db = await this.getDatabase();
    const { deletedCount } = await (await this.resumes()).deleteOne({ _id: id, studentId }, { session });
    if (deletedCount === 0) return;
    for (const name of ["resumeVersions", "proofItems", "verdicts", "resumeReports"]) {
      await db.collection(name).deleteMany({ resumeId: id }, { session });
    }
  }

  async addReport(resume: Resume, report: ReportInput): Promise<void> {
    const db = await this.getDatabase();
    const now = new Date();
    await db.collection<{ _id: string }>("resumeReports").insertOne({
      _id: randomUUID(),
      resumeId: resume._id,
      resumeVersionId: resume.activeVersionId,
      studentId: resume.studentId,
      ...report,
      createdAt: now,
      updatedAt: now,
    } as { _id: string });
  }

  /** Resumes of every student, for the sweep. `jobKeyPrefix` and the resume ID make the job's key. */
  async findStuck(jobKeyPrefix: string): Promise<StuckResume[]> {
    const found = await (
      await this.resumes()
    )
      .aggregate<Resume & { jobs: { state: string; error: StuckResume["jobError"] }[] }>([
        { $match: { status: { $in: [...UNFINISHED] } } },
        { $sort: { updatedAt: 1 } },
        { $set: { jobKey: { $concat: [jobKeyPrefix, "$_id"] } } },
        { $lookup: { from: "jobQueue", localField: "jobKey", foreignField: "key", as: "jobs" } },
        { $match: { $or: [{ jobs: [] }, { "jobs.state": "FAILED" }] } },
        { $limit: SWEEP_LIMIT },
      ])
      .toArray();
    return found.map((resume) => ({ resume: resumeSchema.parse(resume), jobError: resume.jobs[0]?.error ?? null }));
  }

  /** Does nothing when the resume has changed since it was read. */
  async markFailed(resume: Resume, error: ResumeError): Promise<void> {
    await (
      await this.resumes()
    ).updateOne(
      { _id: resume._id, status: resume.status, updatedAt: resume.updatedAt },
      { $set: { status: "FAILED", error, updatedAt: new Date() } },
    );
  }
}

export const resumeRepository = new ResumeRepository(getDb);
