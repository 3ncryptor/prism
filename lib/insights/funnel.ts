import { sortBranches } from "@/lib/insights/bands";
import { countedStudents, UNKNOWN, type SeasonRecords } from "@/lib/insights/records";
import { peopleIn, type People } from "@/lib/insights/share";
import { campusDay } from "@/lib/format/campusTime";
import { hasReached } from "@/lib/schemas/shortlist";

/** I1 Season: where students are lost between resume and offer. */
export const STEPS = ["STUDENTS", "RESUME_READY", "ELIGIBLE", "SHORTLISTED", "INTERVIEWED", "PLACED"] as const;
export type Step = (typeof STEPS)[number];
const STEP_NAMES: Record<Step, string> = {
  STUDENTS: "students", RESUME_READY: "resume ready", ELIGIBLE: "eligible for a job", SHORTLISTED: "shortlisted", INTERVIEWED: "interviewed", PLACED: "offer accepted",
};

export interface FunnelStep extends People {
  step: Step;
  /** Reached the step before this one, and stopped there. */
  lost: People;
}

export interface BranchRow {
  branch: string;
  steps: Record<Step, People>;
}

/**
 * The furthest step of each counted student. Someone at a step counts in all steps before it, also when
 * a resume was deleted since, so what is lost always adds up.
 */
export function furthestSteps(records: SeasonRecords): Map<string, Step> {
  const eligible = new Set(records.results.filter(({ group }) => group !== "NOT_ELIGIBLE").map(({ studentId }) => studentId));
  const entriesOf = Map.groupBy(records.entries, ({ studentId }) => studentId);
  return new Map(
    countedStudents(records).map(({ id, roles, placedByHandOn }) => {
      const entries = entriesOf.get(id) ?? [];
      const step = placedByHandOn || entries.some((entry) => hasReached(entry, "ACCEPTED")) ? "PLACED"
        : entries.some((entry) => hasReached(entry, "INTERVIEWED")) ? "INTERVIEWED"
        : entries.length > 0 ? "SHORTLISTED"
        : eligible.has(id) ? "ELIGIBLE"
        : roles.length > 0 ? "RESUME_READY"
        : "STUDENTS";
      return [id, step];
    }),
  );
}

export const isAtLeast = (step: Step, wanted: Step): boolean => STEPS.indexOf(step) >= STEPS.indexOf(wanted);

export function countFunnel(steps: ReadonlyMap<string, Step>): FunnelStep[] {
  const all = [...steps];
  const idsOf = (matches: (step: Step) => boolean) => peopleIn(all.filter(([, step]) => matches(step)).map(([id]) => id));
  return STEPS.map((step, index) => ({
    step,
    ...idsOf((reached) => isAtLeast(reached, step)),
    lost: idsOf((reached) => index > 0 && reached === STEPS[index - 1]),
  }));
}

export function countByBranch(records: SeasonRecords, steps: ReadonlyMap<string, Step>): BranchRow[] {
  const byBranch = Map.groupBy(countedStudents(records), ({ branch }) => branch ?? UNKNOWN);
  return sortBranches(byBranch.keys()).map((branch) => {
    const students = byBranch.get(branch) ?? [];
    const reached = (step: Step) => peopleIn(students.filter(({ id }) => isAtLeast(steps.get(id) ?? "STUDENTS", step)).map(({ id }) => id));
    return { branch, steps: Object.fromEntries(STEPS.map((step) => [step, reached(step)])) as Record<Step, People> };
  });
}

/** Written by code from the largest loss. */
export function describeFunnel(funnel: readonly FunnelStep[]): string {
  const total = funnel[0].count;
  if (total === 0) return "No students match these filters.";
  const largest = funnel.reduce((most, step) => (step.lost.count > most.lost.count ? step : most));
  if (largest.lost.count === 0) return "No student was lost at any step.";
  const before = STEP_NAMES[STEPS[STEPS.indexOf(largest.step) - 1]];
  return `Most students are lost between "${before}" and "${STEP_NAMES[largest.step]}": ${largest.lost.count} of ${total}.`;
}

export interface TrendDay extends People {
  day: string;
  /** Everyone who accepted up to this day. */
  soFar: number;
}

/** The first day each student was placed. */
export function firstAcceptances({ entries, students }: Pick<SeasonRecords, "entries" | "students">): Map<string, string> {
  const accepted = entries.flatMap(({ studentId, stage, stageDates }) =>
    stage === "ACCEPTED" && stageDates.ACCEPTED ? [[studentId, campusDay(stageDates.ACCEPTED)] as const] : [],
  );
  const byHand = countedStudents({ students }).flatMap(({ id, placedByHandOn }) => (placedByHandOn ? [[id, campusDay(placedByHandOn)] as const] : []));
  // The earliest is written last, so it stays.
  return new Map([...accepted, ...byHand].toSorted((a, b) => b[1].localeCompare(a[1])));
}

/** Only days on which something happened. `yearsLater` puts an earlier season beside this one. */
export function trendOf(accepted: ReadonlyMap<string, string>, yearsLater = 0): TrendDay[] {
  const byDay = Map.groupBy([...accepted], ([, day]) => day);
  let soFar = 0;
  return [...byDay.keys()].sort().map((day) => {
    const people = peopleIn((byDay.get(day) ?? []).map(([id]) => id));
    soFar += people.count;
    return { day: moveYears(day, yearsLater), ...people, soFar };
  });
}

/** 29 February becomes 28 February in a year without one. */
export function moveYears(day: string, years: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const lastDate = new Date(Date.UTC(year + years, month, 0)).getUTCDate();
  return new Date(Date.UTC(year + years, month - 1, Math.min(date, lastDate))).toISOString().slice(0, 10);
}
