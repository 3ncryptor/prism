import { countedStudents, type SeasonRecords } from "@/lib/insights/records";
import { peopleIn, shareOf, type People, type Share } from "@/lib/insights/share";
import { hasReached } from "@/lib/schemas/shortlist";

/** The season's KPIs, defined once for every screen (buildPlan.md section 8.3). */
export interface SeasonKpis {
  /** Students with an accepted offer, or a job found outside Prism, of the students counted. */
  placed: Share & Pick<People, "studentIds">;
  /** Students on no shortlist of the season. */
  neverShortlisted: Share & Pick<People, "studentIds">;
  /** Average days from the upload of a JD to sending its list. Null until a list was sent. */
  daysToShortlist: { days: number | null; jobs: number };
  offersPer10: Per10;
}

export interface Per10 {
  sent: number;
  offers: number;
  /** Null when fewer than 10 were sent. */
  per10: number | null;
  range: { low: number; high: number } | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function seasonKpis(records: SeasonRecords): SeasonKpis {
  const counted = countedStudents(records);
  const students = counted.map(({ id }) => id);
  const byHand = new Set(counted.filter(({ placedByHandOn }) => placedByHandOn).map(({ id }) => id));
  const withEntry = new Set(records.entries.map(({ studentId }) => studentId));
  const accepted = new Set(records.entries.filter((entry) => hasReached(entry, "ACCEPTED")).map(({ studentId }) => studentId));
  const shareWith = (matches: (id: string) => boolean) => {
    const people = peopleIn(students.filter(matches));
    return { ...shareOf(people.count, students.length), studentIds: people.studentIds };
  };
  return {
    placed: shareWith((id) => accepted.has(id) || byHand.has(id)),
    neverShortlisted: shareWith((id) => !withEntry.has(id) && !byHand.has(id)),
    daysToShortlist: daysToShortlist(records),
    offersPer10: per10(records.entries),
  };
}

/** Of the entries that were sent. */
export function per10(entries: SeasonRecords["entries"]): Per10 {
  const sent = entries.filter((entry) => hasReached(entry, "SENT"));
  const { count, total, share, range } = shareOf(sent.filter((entry) => hasReached(entry, "OFFER")).length, sent.length);
  return { sent: total, offers: count, per10: share === null ? null : share * 10, range: range && { low: range.low * 10, high: range.high * 10 } };
}

function daysToShortlist({ jobs, entries }: SeasonRecords): SeasonKpis["daysToShortlist"] {
  const entriesOf = Map.groupBy(entries, ({ jobId }) => jobId);
  const days = jobs.flatMap(({ id, createdAt }) => {
    const sent = (entriesOf.get(id) ?? []).flatMap(({ stageDates }) => stageDates.SENT?.getTime() ?? []);
    return sent.length > 0 ? [Math.max(0, (Math.min(...sent) - createdAt.getTime()) / DAY_MS)] : [];
  });
  return { days: days.length > 0 ? days.reduce((all, one) => all + one, 0) / days.length : null, jobs: days.length };
}
