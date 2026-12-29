import type { OutcomeFields } from "@/lib/db/repositories/shortlistRepository";
import { STAGES, stageRank, type OutcomeInput, type ShortlistEntry } from "@/lib/schemas/shortlist";

/** FURTHER: already past this stage. NOT_SENT: nothing can stop someone who was not sent. ACCEPTED: was not stopped. */
export type MoveProblem = "FURTHER" | "NOT_SENT" | "ACCEPTED";

type Move = Pick<OutcomeInput, "stage" | "reason" | "isCorrection"> & { date: Date; isDateGiven: boolean };
type Moved = Omit<OutcomeFields, "sentGroup" | "lakhs">;

/**
 * What an answer of the company changes. A late reply never moves anyone back. Another stage takes the
 * old reason away, because someone who went on was not stopped.
 */
export function moveStage(entry: Pick<ShortlistEntry, "stage" | "stoppedBy" | "stageDates">, move: Move): Moved | MoveProblem {
  const stage = move.stage === undefined ? entry.stage : move.stage;
  if (stageRank(stage) < stageRank(entry.stage) && !move.isCorrection) return "FURTHER";
  if (move.reason && stage === null) return "NOT_SENT";
  if (move.reason && stage === "ACCEPTED") return "ACCEPTED";

  const kept = stage === entry.stage ? entry.stoppedBy : null;
  return { stage, stoppedBy: move.reason === undefined ? kept : move.reason, stageDates: datesAfter(entry, stage, move) };
}

/** Keeps the day of each stage up to this one. Later ones go with a correction. */
function datesAfter({ stageDates }: Pick<ShortlistEntry, "stageDates">, stage: ShortlistEntry["stage"], { stage: asked, date, isDateGiven }: Move) {
  const reached = STAGES.filter((one) => stageRank(one) <= stageRank(stage));
  const known = Object.fromEntries(reached.flatMap((one) => (stageDates[one] ? [[one, stageDates[one]]] : [])));
  if (!asked || (stageDates[asked] && !isDateGiven)) return known;
  return { ...known, [asked]: date };
}
