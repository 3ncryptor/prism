import type { Db } from "mongodb";

/** Safe to run repeatedly. Each feature adds the indexes for its collections (buildPlan.md section 21). */
export async function ensureIndexes(db: Db): Promise<void> {
  await db.collection("users").createIndex({ email: 1 }, { unique: true });
  // The students of one season, for Insights.
  await db.collection("users").createIndex({ role: 1, "facts.batch.value": 1 });
  // Deletes each counter once its own expiry time has passed.
  await db.collection("rateLimits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

  const officerInvites = db.collection("officerInvites");
  await officerInvites.createIndex({ email: 1 }, { unique: true });
  await officerInvites.createIndex({ tokenHash: 1 });
  await officerInvites.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

  // Used signatures. The AI service saves each one as _id, which is always unique.
  await db.collection("nonces").createIndex({ createdAt: 1 }, { expireAfterSeconds: 120 });

  const jobQueue = db.collection("jobQueue");
  await jobQueue.createIndex({ key: 1 }, { unique: true });
  await jobQueue.createIndex({ state: 1, runAfter: 1, leaseUntil: 1 });
  // At most one running job per slot. ai/prism/jobs/queue.py has two slots.
  await jobQueue.createIndex({ slot: 1 }, { unique: true, partialFilterExpression: { slot: { $type: "number" } } });

  const resumes = db.collection("resumes");
  // The same file for the same role is one resume. Also lists a student's resumes.
  await resumes.createIndex({ studentId: 1, role: 1, contentHash: 1 }, { unique: true });
  await resumes.createIndex({ studentId: 1, role: 1 }, { unique: true, partialFilterExpression: { isPublished: true } });
  // For the sweep that looks for resumes nobody is reading.
  await resumes.createIndex({ status: 1, updatedAt: 1 });
  await db.collection("resumeVersions").createIndex({ resumeId: 1, contentHash: 1, pipelineVersion: 1 }, { unique: true });

  const proofItems = db.collection("proofItems");
  await proofItems.createIndex({ resumeVersionId: 1, itemKey: 1 }, { unique: true });
  await proofItems.createIndex({ resumeId: 1 });
  // Finds a vector that this student's earlier resume already has.
  await proofItems.createIndex({ studentId: 1, textHash: 1 });
  // For deleting a resume.
  await db.collection("verdicts").createIndex({ resumeId: 1 }, { sparse: true });
  await db.collection("resumeReports").createIndex({ resumeId: 1 });

  // The AI service writes one draft per version, also when its job repeats a step.
  await db.collection("checklists").createIndex({ jobId: 1, version: 1 }, { unique: true });

  // One company per name, whatever its case and spaces.
  await db.collection("companies").createIndex({ nameKey: 1 }, { unique: true });
  await db.collection("jobs").createIndex({ companyId: 1, createdAt: -1 });

  const runs = db.collection("runs");
  // One run at a time for a job, even when two officers click together.
  await runs.createIndex({ jobId: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["WAITING", "RUNNING"] } } });
  await runs.createIndex({ jobId: 1, createdAt: -1 });
  // Students see one run of a job, even when two officers publish different ones together.
  await runs.createIndex({ jobId: 1 }, { name: "one_published_run", unique: true, partialFilterExpression: { isPublished: true } });
  const runResults = db.collection("runResults");
  await runResults.createIndex({ runId: 1, studentId: 1 }, { unique: true });
  await runResults.createIndex({ runId: 1, "resumes.resume.resumeId": 1 });
  // For the results screen, and for everything about one student.
  await runResults.createIndex({ runId: 1, group: 1, position: 1 });
  await runResults.createIndex({ studentId: 1 });
  // Results of later resumes, which wait beside a published run.
  await db.collection("runUpdates").createIndex({ runId: 1, studentId: 1 }, { unique: true });
  await db.collection("runUpdates").createIndex({ studentId: 1 });

  // For the first time something was done, such as the first export of a job.
  await db.collection("auditLogs").createIndex({ action: 1, targetId: 1, createdAt: 1 });

  // One answer of an officer for one student, checklist version and resume version.
  const settlements = db.collection("settlements");
  await settlements.createIndex({ jobId: 1, checklistVersion: 1, studentId: 1, versionId: 1 }, { unique: true });
  await settlements.createIndex({ studentId: 1 });

  const threads = db.collection("assistantThreads");
  await threads.createIndex({ jobId: 1, officerId: 1, updatedAt: -1 });
  // For deleting a resume or an account.
  await threads.createIndex({ "turns.proof.resumeId": 1 }, { sparse: true });
  await threads.createIndex({ "turns.students.studentId": 1 }, { sparse: true });

  const shortlists = db.collection("shortlists");
  await shortlists.createIndex({ jobId: 1, studentId: 1 }, { unique: true });
  // Everything about one student, also for deleting an account.
  await shortlists.createIndex({ studentId: 1 });

  await db.collection("placements").createIndex({ studentId: 1 }, { unique: true });

  // For deleting an account.
  await db.collection("announcements").createIndex({ studentIds: 1 });

  // An officer has one view of each name.
  await db.collection("savedViews").createIndex({ officerId: 1, name: 1 }, { unique: true });
}
