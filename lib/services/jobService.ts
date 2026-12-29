import { randomUUID } from "node:crypto";
import type { ClientSession } from "mongodb";
import { inTransaction } from "@/lib/db/client";
import { checklistRepository } from "@/lib/db/repositories/checklistRepository";
import { companyRepository } from "@/lib/db/repositories/companyRepository";
import { jobQueueRepository } from "@/lib/db/repositories/jobQueueRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { deleteFile, saveFile } from "@/lib/files/store";
import { ApiError } from "@/lib/http/errors";
import { checkJob, enqueueJob } from "@/lib/jobs/enqueue";
import { logger } from "@/lib/logger";
import type { Checklist } from "@/lib/schemas/checklist";
import type { Job, JobInput } from "@/lib/schemas/job";
import type { NewQueueJob, QueueJob } from "@/lib/schemas/queueJob";
import { recordAudit } from "@/lib/services/auditService";
import { draftStateOf, isWorking, type DraftState } from "@/lib/services/draftStage";
import { findUsualCriteria } from "@/lib/services/roleCriteriaService";

const JOB_KEY_PREFIX = "jd.draft:";
const MAX_ROLES = 2;

/** What an officer sees of a job. */
export type JobView = Pick<Job, "companyId" | "title" | "isOpen" | "createdAt" | "updatedAt"> &
  DraftState & {
    id: string;
    /** The officer's choice first, then what Prism found in the JD. */
    roles: string[];
    version: number;
  };

export type ChecklistView = Pick<
  Checklist,
  | "version" | "revision" | "status" | "items" | "rules" | "notCheckable" | "unfair"
  | "hasOrder" | "draftedBy" | "notes" | "jdText" | "approvedAt"
>;

/** Which steps of a job are finished. */
export interface JobSteps {
  criteria: boolean;
  /** Someone was chosen from the matches. */
  matches: boolean;
  /** The company has the list, or a part of it. */
  shortlist: boolean;
  /** The company has everyone on it, and students can see their result. */
  share: boolean;
  /** Everyone who was sent accepted, or has a reason why not. */
  outcomes: boolean;
}

/** Everything about one job, read together. */
export interface JobRecords {
  job: Job;
  checklist: Checklist;
  queueJob: QueueJob | null;
}

export class JobNotFoundError extends ApiError {
  constructor() {
    super("NOT_FOUND", "This job does not exist.");
    this.name = "JobNotFoundError";
  }
}

const jobKey = (jobId: string) => `${JOB_KEY_PREFIX}${jobId}`;
async function draftJob({ _id: jobId, fileId, title, role }: Pick<Job, "_id" | "fileId" | "title" | "role">): Promise<NewQueueJob> {
  return { key: jobKey(jobId), type: "jd.draft", payload: { jobId, fileId, version: 1, title, usual: await findUsualCriteria(role) } };
}

export function toJobView({ job, checklist, queueJob }: JobRecords): JobView {
  const { _id: id, companyId, title, role, isOpen, createdAt, updatedAt } = job;
  const roles = [...new Set([role, ...checklist.roleTags])].slice(0, MAX_ROLES);
  return { id, companyId, title, roles, isOpen, createdAt, updatedAt, version: checklist.version, ...draftStateOf(checklist, queueJob) };
}

/** Lists the fields, so that a new private one stays private. */
export function toChecklistView(checklist: Checklist): ChecklistView {
  const { version, revision, status, items, rules, notCheckable, unfair, hasOrder, draftedBy, notes, jdText, approvedAt } = checklist;
  return { version, revision, status, items, rules, notCheckable, unfair, hasOrder, draftedBy, notes, jdText, approvedAt };
}

/** Saves the file, then the job, its first checklist and the work of drafting it together. */
export async function uploadJd(input: JobInput & { companyId: string; officerId: string; data: Uint8Array }): Promise<JobView> {
  const { companyId, officerId, title, role, data } = input;
  if (!(await companyRepository.findById(companyId))) throw new ApiError("NOT_FOUND", "This company does not exist.");

  const file = await saveFile({ data, ownerId: officerId, kind: "JD" });
  const id = randomUUID();
  try {
    const work = await draftJob({ _id: id, fileId: file.id, title, role });
    await inTransaction(async (session) => {
      await jobRepository.create({ id, companyId, title, role, fileId: file.id }, session);
      await checklistRepository.createFirst(id, session);
      await enqueueJob(work, session);
    });
  } catch (error) {
    // The first error is the one worth reporting.
    await deleteFile(file.id, { ownerId: officerId }).catch((err: unknown) =>
      logger.error({ err, fileId: file.id }, "The file of a refused JD was not removed"),
    );
    throw error;
  }
  await recordAudit({ action: "JOB_CREATED", actorId: officerId, targetId: id });
  return toJobView(await findRecords(id));
}

/** Newest first, with the checklist each job has now. All companies when none is named. */
export async function listJobs(companyId?: string): Promise<JobRecords[]> {
  await sweepLostDrafts();
  const jobs = await jobRepository.list(companyId);
  const [checklists, queueJobs] = await Promise.all([
    checklistRepository.findCurrent(jobs),
    jobQueueRepository.findByKeys(jobs.map(({ _id }) => jobKey(_id))),
  ]);
  const checklistOf = new Map(checklists.map((checklist) => [checklist.jobId, checklist]));
  const queueJobOf = new Map(queueJobs.map((queueJob) => [queueJob.key, queueJob]));

  const records = jobs.flatMap((job) => {
    const checklist = checklistOf.get(job._id);
    // A new version saved between the two reads. The next visit shows it.
    return checklist ? [{ job, checklist, queueJob: queueJobOf.get(jobKey(job._id)) ?? null }] : [];
  });
  await Promise.all(records.filter(isBeingDrafted).map(({ job }) => checkJob(jobKey(job._id))));
  return records;
}

export async function getJob(
  id: string,
): Promise<{
  job: JobView & {
    shortlisted: number;
    steps: JobSteps;
    /** The criteria that the newest run uses. Null before the first one. */
    matchedVersion: number | null;
  };
  company: { id: string; name: string };
  checklist: ChecklistView;
}> {
  await sweepLostDrafts();
  const records = await findRecords(id);
  if (isBeingDrafted(records)) await checkJob(jobKey(id));
  const [company, entries, latest, publishedId] = await Promise.all([
    companyRepository.findById(records.job.companyId),
    shortlistRepository.list(id),
    runRepository.findLatest(id),
    runRepository.findPublishedId(id),
  ]);
  if (!company) throw new JobNotFoundError();
  const sent = entries.filter(({ stage }) => stage !== null).length;
  const steps: JobSteps = {
    criteria: records.checklist.status === "APPROVED",
    matches: entries.length > 0,
    shortlist: sent > 0,
    share: sent > 0 && sent === entries.length && publishedId !== null,
    outcomes: sent > 0 && entries.every(({ stage, stoppedBy }) => stage === null || stage === "ACCEPTED" || stoppedBy !== null),
  };
  const matchedVersion = latest && latest.status !== "FAILED" ? latest.checklistVersion : null;
  return {
    job: { ...toJobView(records), shortlisted: entries.length, steps, matchedVersion },
    company: { id: company._id, name: company.name },
    checklist: toChecklistView(records.checklist),
  };
}

/** Lets Prism try the draft again. Refused once an officer has written in it, because it would be lost. */
export async function retryDraft(id: string): Promise<JobView> {
  await inTransaction(async (session) => {
    const records = await findRecords(id, session);
    const { stage, error } = draftStateOf(records.checklist, records.queueJob);
    if (stage !== "FAILED") throw new ApiError("CONFLICT", "Only a draft that failed can be tried again.");
    if (!error?.canRetry) throw new ApiError("CONFLICT", error?.message ?? "Upload another file.");
    await checklistRepository.markRetried(records.checklist, session);
    await jobQueueRepository.retryFailed(jobKey(id), session);
  });
  await checkJob(jobKey(id));
  return toJobView(await findRecords(id));
}

export async function findRecords(id: string, session?: ClientSession): Promise<JobRecords> {
  const job = await jobRepository.findById(id, session);
  const checklist = job && (await checklistRepository.find(id, job.checklistVersion, session));
  if (!checklist) throw new JobNotFoundError();
  return { job, checklist, queueJob: await jobQueueRepository.findByKey(jobKey(id), session) };
}

const isBeingDrafted = ({ checklist, queueJob }: JobRecords) => isWorking(draftStateOf(checklist, queueJob).stage);

/**
 * Makes a lost drafting job again (buildPlan.md section 19.1). There is no scheduler, so each visit
 * to a company or job page does it. A failure here must not hide the page.
 */
async function sweepLostDrafts(): Promise<void> {
  try {
    for (const jobId of await checklistRepository.findLost(JOB_KEY_PREFIX)) {
      const job = await jobRepository.findById(jobId);
      if (!job) continue;
      logger.warn({ jobId }, "A job had no work to draft its checklist");
      await jobQueueRepository.create(await draftJob(job));
      await checkJob(jobKey(jobId));
    }
  } catch (error) {
    logger.error({ err: error }, "The sweep for lost drafts failed");
  }
}
