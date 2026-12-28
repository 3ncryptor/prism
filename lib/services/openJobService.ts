import { randomUUID } from "node:crypto";
import type { ClientSession } from "mongodb";
import { inTransaction } from "@/lib/db/client";
import { jobQueueRepository } from "@/lib/db/repositories/jobQueueRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { ApiError } from "@/lib/http/errors";
import { enqueueJob } from "@/lib/jobs/enqueue";
import { recordAudit } from "@/lib/services/auditService";
import { findRecords } from "@/lib/services/jobService";

/**
 * An open job takes in new resumes by itself: each is matched the way the job's latest finished run
 * was (ai/prism/jobs/update_matches.py). Opening also takes in the ones that came while it was closed.
 *
 * A route that calls this needs `export const maxDuration = 300`.
 */
export async function setJobOpen(jobId: string, isOpen: boolean, officerId: string): Promise<void> {
  const { checklist } = await findRecords(jobId);
  if (isOpen && checklist.status !== "APPROVED") throw new ApiError("CONFLICT", "Approve the checklist first.");
  await inTransaction(async (session) => {
    await jobRepository.setOpen(jobId, isOpen, session);
    if (isOpen) await updateMatches({ jobId }, session);
  });
  await recordAudit({ action: isOpen ? "JOB_OPENED" : "JOB_CLOSED", actorId: officerId, targetId: jobId });
}

/** Matches resumes that the open jobs don't know yet: all of them for one job, or one student's for every job. */
export async function updateMatches(whose: { jobId: string } | { studentId: string }, session: ClientSession): Promise<void> {
  // One that has not started looks at everything when it does, so a second one would find nothing.
  if (await jobQueueRepository.isPlanned("matches.update", whose, session)) return;
  await enqueueJob({ key: `matches.update:${randomUUID()}`, type: "matches.update", payload: whose }, session);
}
