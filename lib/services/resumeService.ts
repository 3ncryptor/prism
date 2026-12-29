import { randomUUID } from "node:crypto";
import type { ClientSession } from "mongodb";
import { inTransaction } from "@/lib/db/client";
import { jobQueueRepository } from "@/lib/db/repositories/jobQueueRepository";
import { resumeRepository, SameResumeError } from "@/lib/db/repositories/resumeRepository";
import { assistantThreadRepository } from "@/lib/db/repositories/assistantThreadRepository";
import { runUpdateRepository } from "@/lib/db/repositories/runUpdateRepository";
import { deleteFile, saveFile } from "@/lib/files/store";
import { ApiError } from "@/lib/http/errors";
import { checkJob, enqueueJob } from "@/lib/jobs/enqueue";
import { logger } from "@/lib/logger";
import type { NewQueueJob } from "@/lib/schemas/queueJob";
import { isBeingRead, type ProofItem, type ReportInput, type Resume, type ResumeReview, type ResumeRole } from "@/lib/schemas/resume";
import { countAskedSkills } from "@/lib/services/skillDemand";
import { updateMatches } from "@/lib/services/openJobService";
import { checkReviewLimit, reserveUpload } from "@/lib/services/rateLimitService";
import { getSkills } from "@/lib/services/skillService";
import { summariseSkills, type SkillSummary } from "@/lib/services/skillSummary";

const JOB_KEY_PREFIX = "resume.read:";
const MAX_FILE_NAME = 120;

/** What a student sees of a resume. Lists the fields, so a new private one stays private. */
export type ResumeView = Pick<
  Resume,
  "role" | "fileName" | "status" | "error" | "isPublished" | "needsCheck" | "hasHiddenText" | "suggestedRoles" | "createdAt" | "updatedAt"
> & { id: string };

export interface ResumeReading {
  items: Omit<ProofItem, "resumeVersionId">[];
  skills: SkillSummary;
}

export class ResumeNotFoundError extends ApiError {
  constructor() {
    super("NOT_FOUND", "This resume does not exist.");
    this.name = "ResumeNotFoundError";
  }
}

function toView(resume: Resume): ResumeView {
  const { _id: id, role, fileName, status, error, isPublished, needsCheck, hasHiddenText, suggestedRoles, createdAt, updatedAt } = resume;
  return { id, role, fileName, status, error, isPublished, needsCheck, hasHiddenText, suggestedRoles, createdAt, updatedAt };
}

const reviewKey = (resumeId: string) => `resume.review:${resumeId}`;
const jobKey = (resumeId: string) => `${JOB_KEY_PREFIX}${resumeId}`;
const readJob = (resumeId: string, studentId: string): NewQueueJob => ({
  key: jobKey(resumeId),
  type: "resume.read",
  payload: { resumeId },
  studentId,
});

/** For showing it back to the student. Control characters could disturb a page or a terminal. */
function cleanFileName(name: string): string {
  return name.replace(/\p{C}/gu, "").trim().slice(0, MAX_FILE_NAME) || "resume.pdf";
}

/** Saves the file, then the resume and its job together. The same file for the same role gives the same resume, read again if that had failed. */
export async function uploadResume(input: {
  studentId: string;
  role: ResumeRole;
  fileName: string;
  data: Uint8Array;
}): Promise<{ resume: ResumeView; isNew: boolean }> {
  const { studentId, role, data } = input;
  const release = await reserveUpload(studentId);
  let undo = release;
  try {
    const file = await saveFile({ data, ownerId: studentId, kind: "RESUME" });
    undo = async () => {
      await release();
      await deleteFile(file.id, { ownerId: studentId });
    };
    const id = randomUUID();
    const fields = { id, studentId, role, fileId: file.id, fileName: cleanFileName(input.fileName), contentHash: file.sha256 };
    try {
      const resume = await inTransaction(async (session) => {
        const created = await resumeRepository.create(fields, session);
        await enqueueJob(readJob(id, studentId), session);
        return created;
      });
      return { resume: toView(resume), isNew: true };
    } catch (error) {
      const same = error instanceof SameResumeError && (await resumeRepository.findSame(studentId, role, file.sha256));
      if (!same) throw error;
      if (same.status !== "FAILED") {
        await undo();
        return { resume: toView(same), isNew: false };
      }
      // Counts as an upload, so a bad file cannot be read without limit.
      await deleteFile(file.id, { ownerId: studentId });
      return { resume: await readAgain(same._id, studentId), isNew: false };
    }
  } catch (error) {
    // The first error is the one worth reporting.
    await undo().catch((err: unknown) => logger.error({ err }, "A refused upload was not cleaned up"));
    throw error;
  }
}

export interface ListedResume extends ResumeView {
  skillsWithoutProof: number;
  /** Lines the review would change. Null without a review. */
  linesToFix: number | null;
}

export async function listResumes(studentId: string): Promise<ListedResume[]> {
  await sweepStuckResumes();
  const resumes = await resumeRepository.listOwn(studentId);
  await Promise.all(resumes.filter(isBeingRead).map((resume) => checkJob(jobKey(resume._id))));

  const versionIds = resumes.flatMap(({ activeVersionId }) => activeVersionId ?? []);
  const [items, skills, reviews] = await Promise.all([resumeRepository.findItems(versionIds), getSkills(), resumeRepository.findReviews(versionIds)]);
  return resumes.map((resume) => {
    const review = reviews.get(resume.activeVersionId ?? "");
    const own = items.filter((item) => item.resumeVersionId === resume.activeVersionId);
    return {
      ...toView(resume),
      skillsWithoutProof: summariseSkills(own, skills).listed.length,
      linesToFix: review?.state === "READY" ? review.points.length : null,
    };
  });
}

/** One resume and what Prism read, or `reading: null` before the first reading is ready. */
export async function getResume(id: string, studentId: string): Promise<{ resume: ResumeView; reading: ResumeReading | null }> {
  await sweepStuckResumes();
  const resume = await findOwn(id, studentId);
  if (isBeingRead(resume)) await checkJob(jobKey(id));
  if (!resume.activeVersionId) return { resume: toView(resume), reading: null };

  const [items, skills] = await Promise.all([resumeRepository.findItems([resume.activeVersionId]), getSkills()]);
  return {
    resume: toView(resume),
    reading: { items: items.map(withoutVersion), skills: summariseSkills(items, skills) },
  };
}

function withoutVersion({ itemKey, type, title, text, skills, months, hasOutcome }: ProofItem) {
  return { itemKey, type, title, text, skills, months, hasOutcome };
}

/** WORKING: it is on its way. TOMORROW: today's free AI limit is used. MISSING: nobody has asked for it, or it did not work. */
export type ReviewView =
  | (Extract<ResumeReview, { state: "READY" }> & { titles: Record<string, string> })
  | { state: "PRIVATE_DETAILS" | "WORKING" | "TOMORROW" }
  | { state: "MISSING"; error: string | null };

export interface AskedSkill {
  label: string;
  /** Open jobs that ask for it. */
  jobs: number;
}

/** Null before the resume was read. */
export async function getReview(id: string, studentId: string): Promise<{ review: ReviewView; toShow: AskedSkill[] } | null> {
  const { activeVersionId: versionId } = await findOwn(id, studentId);
  if (!versionId) return null;
  const [reviews, items, skills, asked] = await Promise.all([
    resumeRepository.findReviews([versionId]),
    resumeRepository.findItems([versionId]),
    getSkills(),
    countAskedSkills(),
  ]);
  const review = reviews.get(versionId);
  return {
    review:
      review?.state === "READY"
        ? { ...review, titles: Object.fromEntries(items.map(({ itemKey, title }) => [itemKey, title])) }
        : (review ?? (await findReviewWork(id))),
    toShow: summariseSkills(items, skills)
      .listed.map(({ name, label }) => ({ label, jobs: asked.get(name) ?? 0 }))
      .sort((a, b) => b.jobs - a.jobs || a.label.localeCompare(b.label)),
  };
}

/** The reading of a resume ends with its review. A job of its own does it when the student asks. */
async function findReviewWork(id: string): Promise<ReviewView> {
  const jobs = await Promise.all([jobKey(id), reviewKey(id)].map(checkJob));
  const working = jobs.find((job) => job?.state === "WAITING" || job?.state === "RUNNING");
  if (working) return { state: working.waitReason === "QuotaReached" ? "TOMORROW" : "WORKING" };
  return { state: "MISSING", error: jobs[1]?.state === "FAILED" ? (jobs[1].error?.message ?? null) : null };
}

/** Does nothing when the review is there or on its way. */
export async function askForReview(id: string, studentId: string): Promise<void> {
  const found = await getReview(id, studentId);
  if (!found) throw new ApiError("CONFLICT", "This resume is not ready yet.");
  if (found.review.state !== "MISSING") return;
  await checkReviewLimit(studentId);
  await inTransaction(async (session) => {
    await jobQueueRepository.remove(reviewKey(id), session);
    await enqueueJob({ key: reviewKey(id), type: "resume.review", payload: { resumeId: id }, studentId }, session);
  });
}

export async function publishResume(id: string, studentId: string, isPublished: boolean): Promise<ResumeView> {
  await inTransaction(async (session) => {
    const resume = await resumeRepository.findOwn(id, studentId, session);
    if (!resume) throw new ResumeNotFoundError();
    if (isPublished && !resume.activeVersionId) {
      throw new ApiError("CONFLICT", "This resume is not ready yet.");
    }
    await resumeRepository.setPublished(resume, isPublished, session);
    await matchAgain(studentId, isPublished, session);
  });
  return toView(await findOwn(id, studentId));
}

export async function retryResume(id: string, studentId: string): Promise<ResumeView> {
  const { status, error } = await findOwn(id, studentId);
  if (status !== "FAILED") throw new ApiError("CONFLICT", "Only a resume that failed can be tried again.");
  if (!error?.canRetry) throw new ApiError("CONFLICT", error?.message ?? "Upload another file.");
  return readAgain(id, studentId);
}

/** Does nothing when another request already started it. */
async function readAgain(id: string, studentId: string): Promise<ResumeView> {
  await inTransaction(async (session) => {
    const resume = await resumeRepository.findOwn(id, studentId, session);
    if (!resume) throw new ResumeNotFoundError();
    if (resume.status !== "FAILED") return;
    await resumeRepository.markWaiting(id, studentId, session);
    const isBack = await jobQueueRepository.retryFailed(jobKey(id), session);
    if (!isBack) await jobQueueRepository.create(readJob(id, studentId), session);
  });
  await checkJob(jobKey(id));
  return toView(await findOwn(id, studentId));
}

/** Removes the file first. If the rest then fails, the student still sees the resume and can delete it again. */
export async function deleteResume(id: string, studentId: string): Promise<void> {
  const resume = await findOwn(id, studentId);
  await deleteFile(resume.fileId, { ownerId: studentId });
  await inTransaction(async (session) => {
    await resumeRepository.remove(id, studentId, session);
    await jobQueueRepository.remove(jobKey(id), session);
    await jobQueueRepository.remove(reviewKey(id), session);
    await matchAgain(studentId, false, session);
    await assistantThreadRepository.removeOfResume(id, session);
  });
  // Again, for an answer that was saved while this went on.
  await assistantThreadRepository.removeOfResume(id);
}

/**
 * After the student's resumes in use changed. Results that wait for an officer were made from the
 * earlier ones, so they go. The open jobs make them again from what is in use now.
 */
async function matchAgain(studentId: string, isNew: boolean, session: ClientSession): Promise<void> {
  const removed = await runUpdateRepository.removeStudent(studentId, session);
  if (isNew || removed > 0) await updateMatches({ studentId }, session);
}

/** For deleting an account. */
export async function deleteAllResumes(studentId: string): Promise<void> {
  for (const { _id: id } of await resumeRepository.listOwn(studentId)) await deleteResume(id, studentId);
}

export async function reportReading(id: string, studentId: string, report: ReportInput): Promise<void> {
  const resume = await findOwn(id, studentId);
  if (!resume.activeVersionId) throw new ApiError("CONFLICT", "This resume is not ready yet.");
  if (report.itemKey !== null) {
    const items = await resumeRepository.findItems([resume.activeVersionId]);
    if (!items.some(({ itemKey }) => itemKey === report.itemKey)) {
      throw new ApiError("INVALID", "Check the values you entered.", { itemKey: "This entry does not exist." });
    }
  }
  await resumeRepository.addReport(resume, report);
}

async function findOwn(id: string, studentId: string): Promise<Resume> {
  const resume = await resumeRepository.findOwn(id, studentId);
  if (!resume) throw new ResumeNotFoundError();
  return resume;
}

/**
 * Repairs resumes that nobody is reading (buildPlan.md section 19.1), whoever owns them: a lost job is
 * made again, and a job that gave up shows its reason. There is no scheduler, so each visit to a
 * resume page does it. A failure here must not hide the student's page.
 */
export async function sweepStuckResumes(): Promise<void> {
  try {
    const stuck = await resumeRepository.findStuck(JOB_KEY_PREFIX);
    for (const { resume, jobError } of stuck) {
      if (jobError) {
        await resumeRepository.markFailed(resume, { ...jobError, canRetry: true });
        continue;
      }
      logger.warn({ resumeId: resume._id }, "A resume had no job");
      await jobQueueRepository.create(readJob(resume._id, resume.studentId));
      await checkJob(jobKey(resume._id));
    }
  } catch (error) {
    logger.error({ err: error }, "The sweep for stuck resumes failed");
  }
}
