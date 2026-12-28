import type { ClientSession, Collection } from "mongodb";
import { getDb } from "@/lib/db/client";
import type { ResumeRole } from "@/lib/schemas/resume";
import { jobSchema, type Job } from "@/lib/schemas/job";

export interface NewJob {
  id: string;
  companyId: string;
  title: string;
  role: ResumeRole;
  fileId: string;
}

export class JobRepository {
  constructor(private readonly getCollection: () => Promise<Collection<Job>>) {}

  async create({ id, ...fields }: NewJob, session: ClientSession): Promise<Job> {
    const now = new Date();
    const job: Job = { _id: id, ...fields, checklistVersion: 1, isOpen: true, createdAt: now, updatedAt: now };
    await (await this.getCollection()).insertOne(job, { session });
    return job;
  }

  async findById(id: string, session?: ClientSession): Promise<Job | null> {
    const job = await (await this.getCollection()).findOne({ _id: id }, { session });
    return job ? jobSchema.parse(job) : null;
  }

  /** Newest first. Every company's jobs when no company is named. */
  async list(companyId?: string): Promise<Job[]> {
    const jobs = await (await this.getCollection()).find(companyId ? { companyId } : {}).sort({ createdAt: -1 }).toArray();
    return jobs.map((job) => jobSchema.parse(job));
  }

  async setOpen(id: string, isOpen: boolean, session: ClientSession): Promise<void> {
    await (await this.getCollection()).updateOne({ _id: id }, { $set: { isOpen, updatedAt: new Date() } }, { session });
  }

  /** After its checklist changed. Also counts as activity for the company. */
  async setChecklistVersion(id: string, checklistVersion: number, session: ClientSession): Promise<void> {
    await (await this.getCollection()).updateOne({ _id: id }, { $set: { checklistVersion, updatedAt: new Date() } }, { session });
  }
}

export const jobRepository = new JobRepository(async () => (await getDb()).collection<Job>("jobs"));
