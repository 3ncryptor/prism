import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { placementRepository } from "@/lib/db/repositories/placementRepository";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { runResultRepository } from "@/lib/db/repositories/runResultRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { ApiError } from "@/lib/http/errors";
import type { Group } from "@/lib/schemas/run";
import type { ShortlistEntry, ShortlistInput } from "@/lib/schemas/shortlist";
import { recordAudit } from "@/lib/services/auditService";
import { JobNotFoundError } from "@/lib/services/jobService";
import { findContext, toRows, type ResultRow } from "@/lib/services/resultService";
import { findSettled } from "@/lib/services/settlementService";

export type ShortlistEntryView = Pick<ShortlistEntry, "studentId" | "note" | "overrideReason">;

export interface ShortlistRow
  extends ShortlistEntryView, Pick<ShortlistEntry, "stage" | "stoppedBy" | "stageDates" | "lakhs">, Pick<ResultRow, "name" | "core" | "confidence"> {
  email: string;
  /** Null when the newest run has no result for this student. */
  group: Group | null;
  /** Something that happened since, to settle before the list is sent. */
  warning: "WITHDREW" | "PLACED" | null;
}

export const needsReason = (group: Group): boolean => group !== "STRONG" && group !== "GOOD";

const toView = ({ studentId, note, overrideReason }: ShortlistEntry): ShortlistEntryView => ({ studentId, note, overrideReason });

/** Adds a student, or changes the note or reason. Someone Prism didn't call Strong or Good needs a reason. */
export async function saveEntry(jobId: string, studentId: string, input: ShortlistInput, officerId: string): Promise<ShortlistEntryView> {
  if (!(await jobRepository.findById(jobId))) throw new JobNotFoundError();
  const earlier = await shortlistRepository.find(jobId, studentId);
  const { group, isSettled } = await standingOf(jobId, studentId);
  // A result can go when a new run leaves the student out. The entry stays, and its note can change.
  if (!earlier && !group) throw new ApiError("NOT_FOUND", "This student has no result for this job.");

  const isOverride = group !== null && needsReason(group) && !isSettled;
  const isReasonMissing = input.reason === undefined ? !earlier : input.reason === "";
  if (isOverride && isReasonMissing) {
    const message = "Say in one line why you add this student.";
    throw new ApiError("INVALID", message, { reason: message });
  }
  const changes = {
    ...(input.note !== undefined && { note: input.note }),
    ...(input.reason !== undefined && { overrideReason: input.reason || null }),
  };
  const entry = await shortlistRepository.save({ jobId, studentId }, changes, officerId);
  const action = earlier ? "SHORTLIST_EDITED" : isOverride ? "SHORTLIST_OVERRIDDEN" : "SHORTLIST_ADDED";
  await recordAudit({ action, actorId: officerId, targetId: entry._id });
  return toView(entry);
}

/** Removing someone who isn't there is fine: two officers may do it together. What was sent stays on record. */
export async function removeEntry(jobId: string, studentId: string, officerId: string): Promise<void> {
  if (!(await jobRepository.findById(jobId))) throw new JobNotFoundError();
  const removed = await shortlistRepository.removeUnsent(jobId, studentId);
  if (!removed && (await shortlistRepository.find(jobId, studentId))) {
    throw new ApiError("CONFLICT", "This student was already sent. Correct the stage first if that is wrong.");
  }
  if (removed) await recordAudit({ action: "SHORTLIST_REMOVED", actorId: officerId, targetId: removed });
}

/** `isSettled`: an officer looked at the student and already said why they can be sent. */
async function standingOf(jobId: string, studentId: string): Promise<{ group: Group | null; isSettled: boolean }> {
  const run = await runRepository.findShown(jobId);
  const result = run && (await runResultRepository.find(run._id, studentId));
  if (!result) return { group: null, isSettled: false };
  const settled = (await findSettled(run, [result])).get(studentId);
  return { group: result.group, isSettled: settled?.decision === "SUITABLE" };
}

/** Best first, in the order of the results. The screen, the printed page and the CSV all show these rows. */
export async function getShortlist(jobId: string): Promise<{ rows: ShortlistRow[]; strong: number }> {
  const [entries, run] = await Promise.all([shortlistRepository.list(jobId), runRepository.findShown(jobId)]);
  const ids = entries.map(({ studentId }) => studentId);
  const context = run && (await findContext(run));
  const [users, placed, placedByHand, results, counts] = await Promise.all([
    userRepository.findByIds(ids),
    shortlistRepository.findPlacedElsewhere(jobId, ids),
    placementRepository.list(ids),
    context ? runResultRepository.findMany(context.run._id, ids).then((found) => toRows(found, context)) : [],
    run ? runResultRepository.countGroups(run._id) : { STRONG: 0 },
  ]);
  const elsewhere = new Set([...placed, ...placedByHand.map(({ studentId }) => studentId)]);
  const userOf = new Map(users.map((user) => [user._id, user]));
  const resultOf = new Map(results.map((row) => [row.studentId, row]));

  const rows = entries.flatMap((entry) => {
    const user = userOf.get(entry.studentId);
    const result = resultOf.get(entry.studentId);
    if (!user) return [];
    const { name, email, availableForPlacement } = user;
    const warning = availableForPlacement === false ? "WITHDREW" : elsewhere.has(entry.studentId) ? "PLACED" : null;
    const { group = null, core = null, confidence = null } = result ?? {};
    const { stage, stoppedBy, stageDates, lakhs } = entry;
    return [{ ...toView(entry), stage, stoppedBy, stageDates, lakhs, name, email, group, core, confidence, warning } satisfies ShortlistRow];
  });
  return { rows: inOrder(rows, resultOf), strong: counts.STRONG ?? 0 };
}

const GROUP_PLACE: Record<Group, number> = { STRONG: 0, GOOD: 1, PARTIAL: 2, FEW: 3, NEEDS_LOOK: 4, NOT_ELIGIBLE: 5 };

function inOrder(rows: ShortlistRow[], resultOf: Map<string, ResultRow>): ShortlistRow[] {
  const place = ({ studentId, group }: ShortlistRow) => [group ? GROUP_PLACE[group] : 6, resultOf.get(studentId)?.position ?? Infinity];
  return rows
    .map((row) => ({ row, place: place(row) }))
    .sort((a, b) => a.place[0] - b.place[0] || (a.place[1] === b.place[1] ? 0 : a.place[1] - b.place[1]))
    .map(({ row }) => row);
}
