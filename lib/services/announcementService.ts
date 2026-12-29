import type { ClientSession } from "mongodb";
import { announcementRepository } from "@/lib/db/repositories/announcementRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { ApiError } from "@/lib/http/errors";
import type { AnnouncementInput } from "@/lib/schemas/announcement";
import { recordAudit } from "@/lib/services/auditService";

export interface AnnouncementView {
  showNames: boolean;
  publishedAt: Date;
  /** Students on the list that was told. */
  total: number;
  /** How the shortlist differs from it by now. */
  added: number;
  removed: number;
}

const listNow = async (jobId: string, session?: ClientSession) => (await shortlistRepository.list(jobId, session)).map(({ studentId }) => studentId);

/** Part of publishing a run. Tells students who is on the shortlist at this moment. */
export async function announce(run: { _id: string; jobId: string }, showNames: boolean, session: ClientSession): Promise<void> {
  const studentIds = await listNow(run.jobId, session);
  await announcementRepository.publish({ _id: run._id, jobId: run.jobId, studentIds, showNames, publishedAt: new Date() }, session);
}

/** Null for a run that was never published. */
export async function getAnnouncement(runId: string): Promise<AnnouncementView | null> {
  const told = await announcementRepository.find(runId);
  if (!told) return null;
  const now = new Set(await listNow(told.jobId));
  const { showNames, publishedAt, studentIds } = told;
  const kept = studentIds.filter((id) => now.has(id)).length;
  return { showNames, publishedAt, total: studentIds.length, added: now.size - kept, removed: studentIds.length - kept };
}

/** Changes what students see, without a new message. */
export async function changeAnnouncement(runId: string, { showNames, updateList }: AnnouncementInput, actorId: string): Promise<AnnouncementView> {
  const told = await announcementRepository.find(runId);
  if (!told) throw new ApiError("NOT_FOUND", "These results were never published.");
  await announcementRepository.update(runId, {
    ...(showNames !== undefined && { showNames }),
    ...(updateList && { studentIds: await listNow(told.jobId) }),
  });
  await recordAudit({ action: "ANNOUNCEMENT_CHANGED", actorId, targetId: runId });
  return (await getAnnouncement(runId))!;
}
