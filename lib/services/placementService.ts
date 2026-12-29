import { placementRepository } from "@/lib/db/repositories/placementRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { campusDay, fromCampusDay } from "@/lib/format/campusTime";
import { ApiError } from "@/lib/http/errors";
import type { Placement, PlacementInput, PlacementStatus } from "@/lib/schemas/placement";
import { hasReached, type ShortlistEntry } from "@/lib/schemas/shortlist";
import { recordAudit } from "@/lib/services/auditService";

const USER_ID = /^[0-9a-f]{24}$/;

type Progress = Pick<ShortlistEntry, "stage" | "stoppedBy">;

/** `lib/db/repositories/studentListRepository.ts` asks the database the same question for a whole list. */
export function statusOf(entries: readonly Progress[], isPlacedByHand: boolean): PlacementStatus {
  if (isPlacedByHand || entries.some((entry) => hasReached(entry, "ACCEPTED"))) return "PLACED";
  return entries.some((entry) => hasReached(entry, "SENT") && !entry.stoppedBy) ? "IN_PROCESS" : "NOT_PLACED";
}

/** Records a job found outside Prism. From then on the student is left out of matching. */
export async function placeStudent(studentId: string, { on, ...input }: PlacementInput, officerId: string): Promise<Placement> {
  await checkStudent(studentId);
  if (on > campusDay(new Date())) {
    const message = "This day is still to come.";
    throw new ApiError("INVALID", message, { on: message });
  }
  if ((await shortlistRepository.listOfStudent(studentId)).some((entry) => hasReached(entry, "ACCEPTED"))) {
    throw new ApiError("CONFLICT", "This student already accepted an offer here. Correct it in the outcomes of that job.");
  }
  const placement = await placementRepository.save(studentId, { ...input, placedOn: fromCampusDay(on) }, officerId);
  await recordAudit({ action: "STUDENT_PLACED", actorId: officerId, targetId: studentId });
  return placement;
}

/** Takes back what was recorded by hand. Undoing twice is fine. */
export async function undoPlacement(studentId: string, officerId: string): Promise<void> {
  await checkStudent(studentId);
  if (await placementRepository.remove(studentId)) {
    await recordAudit({ action: "STUDENT_PLACEMENT_UNDONE", actorId: officerId, targetId: studentId });
  }
}

async function checkStudent(studentId: string): Promise<void> {
  const [user] = USER_ID.test(studentId) ? await userRepository.findByIds([studentId]) : [];
  if (user?.role !== "STUDENT") throw new ApiError("NOT_FOUND", "This student does not exist.");
}
