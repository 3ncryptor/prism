import { coreItems } from "@/lib/results/marks";
import { countedStudents, type SeasonJob, type SeasonRecords, type SeasonResult } from "@/lib/insights/records";
import type { ItemMark } from "@/lib/schemas/runResult";

/** I2 Left behind: what stopped each student who is on no shortlist. */
export const STOPS = ["NO_RESUME", "NOT_COMPARED", "NO_RULE_MET", "ONLY_LISTED", "SKILL_MISSING", "RANKED_BELOW", "NEEDS_LOOK"] as const;
export type Stop = (typeof STOPS)[number];

/** Turns the table into a list of things to do. */
export const WHO_CAN_FIX: Record<Stop, "STUDENT" | "OFFICER" | "COMPANY" | "TRAINING"> = {
  NO_RESUME: "STUDENT",
  NOT_COMPARED: "OFFICER",
  NO_RULE_MET: "COMPANY",
  ONLY_LISTED: "STUDENT",
  SKILL_MISSING: "TRAINING",
  RANKED_BELOW: "OFFICER",
  NEEDS_LOOK: "OFFICER",
};

export interface LeftBehind {
  studentId: string;
  /** SKILLS: the marks of `best` tell whether a skill is only listed or missing. */
  stop: Stop | "SKILLS";
  /** The student's best result. For RANKED_BELOW the best one that is Strong or Good. */
  best: SeasonResult | null;
  /** RANKED_BELOW: places behind the last Strong or Good student on that shortlist. Null when that says nothing. */
  placesBehind: number | null;
}

/** Each student once, under the first thing that stopped them, in the order the work happens. */
export function findLeftBehind(records: SeasonRecords): LeftBehind[] {
  const listed = new Set(records.entries.map(({ studentId }) => studentId));
  const resultsOf = Map.groupBy(records.results, ({ studentId }) => studentId);
  const lastPlaces = lastPlaceOf(records);
  return countedStudents(records)
    .filter(({ id, placedByHandOn }) => !listed.has(id) && !placedByHandOn)
    .map(({ id: studentId, roles }) => {
      const all = resultsOf.get(studentId) ?? [];
      const found = (stop: LeftBehind["stop"], best: SeasonResult | null = null) => ({ studentId, stop, best, placesBehind: null });
      if (roles.length === 0) return found("NO_RESUME");
      if (all.length === 0) return found("NOT_COMPARED");
      const eligible = all.filter(({ group }) => group !== "NOT_ELIGIBLE");
      if (eligible.length === 0) return found("NO_RULE_MET");
      const good = bestOf(eligible.filter(({ group }) => group === "STRONG" || group === "GOOD"));
      if (good) return { ...found("RANKED_BELOW", good), placesBehind: placesBehind(good, lastPlaces) };
      const unsettled = bestOf(eligible.filter(({ group }) => group === "NEEDS_LOOK"));
      return unsettled ? found("NEEDS_LOOK", unsettled) : found("SKILLS", bestOf(eligible));
    });
}

function bestOf(results: readonly SeasonResult[]): SeasonResult | null {
  const isBetter = (a: SeasonResult, b: SeasonResult) => (a.score ?? -1) - (b.score ?? -1) || a.jobId.localeCompare(b.jobId);
  return results.toSorted((a, b) => isBetter(b, a))[0] ?? null;
}

/** The lowest place on each shortlist. Students added against Prism's group have none that compares. */
function lastPlaceOf({ results, entries }: SeasonRecords): Map<string, number> {
  const listed = new Set(entries.map(({ jobId, studentId }) => `${jobId} ${studentId}`));
  const places = results.filter(({ jobId, studentId, group }) => (group === "STRONG" || group === "GOOD") && listed.has(`${jobId} ${studentId}`));
  return new Map([...Map.groupBy(places, ({ jobId }) => jobId)].map(([jobId, all]) => [jobId, Math.max(...all.map(({ position }) => position ?? 0))]));
}

function placesBehind({ jobId, position }: SeasonResult, lastPlaces: ReadonlyMap<string, number>): number | null {
  const last = lastPlaces.get(jobId);
  return position !== null && last !== undefined && position > last ? position - last : null;
}

const SHOWN_FROM = 0.5; // as `good_core_min` in ai/prism/models/settings.py
const LISTED_FROM = 0.5;

/** What a result lacks: LISTED when every missing requirement is at least named in the resume. Null: nothing. */
export function skillGap(items: SeasonJob["items"], marks: readonly Pick<ItemMark, "itemId" | "mark" | "chances" | "basis">[]): "LISTED" | "MISSING" | null {
  const markOf = new Map(marks.map((mark) => [mark.itemId, mark]));
  const lacking = (wanted: SeasonJob["items"]) => wanted.map(({ id }) => markOf.get(id)).filter((mark) => (mark?.mark ?? 0) < SHOWN_FROM);
  // With every core item shown, another must-have cost the marks, or else something that is nice to have.
  const gaps = [coreItems(items), items.filter(({ kind }) => kind === "MUST"), items].map(lacking).find((some) => some.length > 0);
  if (!gaps) return null;
  const isListed = (mark: (typeof gaps)[number]) => mark?.basis === "CODE_RAISED" || (mark?.chances?.d ?? 0) >= LISTED_FROM;
  return gaps.every(isListed) ? "LISTED" : "MISSING";
}

/** Whether a core requirement is named in the resume but not shown in any work. */
export function listsCoreOnly(items: SeasonJob["items"], marks: Parameters<typeof skillGap>[1]): boolean {
  const core = new Set(coreItems(items).map(({ id }) => id));
  return marks.some(({ itemId, basis, chances }) => core.has(itemId) && (basis === "CODE_RAISED" || (chances?.d ?? 0) >= LISTED_FROM));
}
