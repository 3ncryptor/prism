import { STAGES, type ShortlistEntry } from "@/lib/schemas/shortlist";

/**
 * The four numbers of the first page, as buildPlan.md section 8.3 defines them, over all seasons and
 * with the start of the month. Insights counts one season by the same rules (lib/insights/kpis.ts).
 */

type Stage = (typeof STAGES)[number];
export type CountedEntry = Pick<ShortlistEntry, "studentId" | "jobId" | "stage" | "stoppedBy" | "stageDates" | "createdAt" | "updatedAt">;

export interface KpiFacts {
  /** Students available for placement now, without those already placed. Nobody records who was available earlier. */
  available: { id: string; createdAt: Date }[];
  entries: CountedEntry[];
  /** Jobs found outside Prism. */
  placedByHand: { studentId: string; placedOn: Date }[];
  /** When each JD came. */
  jobs: { id: string; createdAt: Date }[];
  /** Students whom the rules of at least one job let in. */
  everEligible: Set<string>;
}

/** `previous` is the same number when this month began. Null: there was nothing to measure. */
export interface TodayKpis {
  placed: { value: number; of: number; previous: number };
  neverShortlisted: { value: number; eligible: number; previous: number | null } | null;
  daysToShortlist: { value: number; previous: number | null } | null;
  offersPer10Sent: { value: number; previous: number | null } | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const oneDecimal = (value: number) => Math.round(value * 10) / 10;

/** When the entry got this far, or null. A stage that was skipped counts from the next one with a date. */
export function reachedAt(entry: CountedEntry, stage: Stage): Date | null {
  if (!entry.stage || STAGES.indexOf(entry.stage) < STAGES.indexOf(stage)) return null;
  const dates = STAGES.slice(STAGES.indexOf(stage)).flatMap((later) => entry.stageDates[later] ?? []);
  return dates.length > 0 ? new Date(Math.min(...dates.map(Number))) : entry.updatedAt;
}

export function findKpis(facts: KpiFacts, now: Date, monthStart: Date): TodayKpis {
  const never = findNeverShortlisted(facts, now);
  const before = findNeverShortlisted(facts, monthStart);
  return {
    placed: { value: countPlaced(facts, now), of: countCounted(facts), previous: countPlaced(facts, monthStart) },
    neverShortlisted: never && { value: never.length, eligible: never.filter((id) => facts.everEligible.has(id)).length, previous: before && before.length },
    daysToShortlist: compare((until) => averageDays(facts, until), now, monthStart),
    offersPer10Sent: compare((until) => offersPer10(facts, until), now, monthStart),
  };
}

function compare(measure: (until: Date) => number | null, now: Date, monthStart: Date): { value: number; previous: number | null } | null {
  const value = measure(now);
  return value === null ? null : { value, previous: measure(monthStart) };
}

const isBy = (moment: Date | null, until: Date) => moment !== null && moment <= until;

const findPlaced = ({ entries, placedByHand }: KpiFacts, until: Date): Set<string> => {
  const accepted = entries.filter((entry) => isBy(reachedAt(entry, "ACCEPTED"), until));
  return new Set([...accepted, ...placedByHand.filter(({ placedOn }) => placedOn <= until)].map(({ studentId }) => studentId));
};

const countPlaced = (facts: KpiFacts, until: Date): number => findPlaced(facts, until).size;

/** Someone who stopped looking after accepting an offer must not fall out of the share. */
const countCounted = (facts: KpiFacts): number => new Set([...facts.available.map(({ id }) => id), ...findPlaced(facts, new Date(8.64e15))]).size;

/** Null until a student was shortlisted anywhere. Before that it is only true of everyone. */
function findNeverShortlisted({ available, entries }: KpiFacts, until: Date): string[] | null {
  const shortlisted = new Set(entries.filter(({ createdAt }) => createdAt <= until).map(({ studentId }) => studentId));
  if (shortlisted.size === 0) return null;
  return available.filter(({ id, createdAt }) => createdAt <= until && !shortlisted.has(id)).map(({ id }) => id);
}

/** From the upload of a JD to the first student sent for it. */
export function averageDays({ jobs, entries }: Pick<KpiFacts, "jobs" | "entries">, until: Date): number | null {
  const entriesOf = Map.groupBy(entries, ({ jobId }) => jobId);
  const days = jobs.flatMap(({ id, createdAt }) => {
    const sent = (entriesOf.get(id) ?? []).flatMap(({ stageDates }) => stageDates.SENT?.getTime() ?? []);
    const first = Math.min(...sent);
    return sent.length > 0 && first <= until.getTime() ? [Math.max(0, (first - createdAt.getTime()) / DAY_MS)] : [];
  });
  return days.length > 0 ? oneDecimal(days.reduce((sum, count) => sum + count, 0) / days.length) : null;
}

function offersPer10({ entries }: KpiFacts, until: Date): number | null {
  const count = (stage: Stage) => entries.filter((entry) => isBy(reachedAt(entry, stage), until)).length;
  const sent = count("SENT");
  return sent > 0 ? oneDecimal((count("OFFER") / sent) * 10) : null;
}
