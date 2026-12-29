import { SMALLEST_SHARE, type Share } from "@/lib/insights/share";
import type { SeasonKpis } from "@/lib/insights/kpis";
import type { SeasonView } from "@/lib/services/insightsService";
import type { TodayKpis } from "@/lib/today/kpis";

/** The sentences of the Dashboard. Code writes each from the figures, so none can claim what the numbers don't say. */

export const percent = (part: number): string => `${Math.round(part * 100)}%`;
export const sayShare = ({ count, total, share }: Pick<Share, "count" | "total" | "share">): string =>
  share === null ? `${count} of ${total}` : `${percent(share)}, ${count} of ${total}`;
const oneDecimal = (value: number) => Math.round(value * 10) / 10;

export const STEP_LABELS = {
  STUDENTS: "Students",
  RESUME_READY: "Resume ready",
  ELIGIBLE: "Eligible for a job",
  SHORTLISTED: "Shortlisted",
  INTERVIEWED: "Interviewed",
  PLACED: "Placed",
} as const;

/** The season's numbers in the shape that Today draws, so both pages draw them the same way. */
export function asTodayKpis(kpis: SeasonKpis, eligible: number): TodayKpis {
  const { placed, neverShortlisted, daysToShortlist, offersPer10 } = kpis;
  const { sent, offers } = offersPer10;
  return {
    placed: { value: placed.count, of: placed.total, previous: 0 },
    neverShortlisted: neverShortlisted.count === neverShortlisted.total ? null : { value: neverShortlisted.count, eligible, previous: null },
    daysToShortlist: daysToShortlist.days === null ? null : { value: oneDecimal(daysToShortlist.days), previous: null },
    offersPer10Sent: sent === 0 ? null : { value: oneDecimal((offers / sent) * 10), previous: null },
  };
}

export function titleOf({ standing: { placed, inProcess, notPlaced } }: Pick<SeasonView, "standing">): string {
  if (placed.count + inProcess.count + notPlaced.count === 0) return "No students in this view";
  return `${placed.count} placed, ${inProcess.count} in process, ${notPlaced.count} still to place`;
}

export function sayTrend({ change, accepted }: Pick<SeasonView, "change" | "accepted">, today: string): string {
  const now = accepted.thisSeason.at(-1)?.soFar ?? 0;
  if (!change || accepted.lastSeason.length === 0) return now === 0 ? "Nobody is placed yet" : `${now} placed so far`;
  const then = accepted.lastSeason.findLast(({ day }) => day <= today)?.soFar ?? 0;
  if (now === then) return "Placements are level with last season";
  return `Placements are ${Math.abs(now - then)} ${now > then ? "ahead of" : "behind"} last season`;
}

export function sayStanding({ standing: { placed, inProcess, notPlaced } }: Pick<SeasonView, "standing">): string {
  const total = placed.count + inProcess.count + notPlaced.count;
  return `${notPlaced.count} of ${total} are in no process yet`;
}

export function sayPackages({ packages: { median } }: Pick<SeasonView, "packages">): string {
  return median === null ? "No package is recorded yet" : `Half of the packages are ${oneDecimal(median)} lakh a year or more`;
}

const LOW_CGPA = 7;
export function sayCgpa({ byCgpa: { bins } }: Pick<SeasonView, "byCgpa">): string {
  const low = bins.filter(({ to }) => to !== null && to <= LOW_CGPA);
  const total = low.reduce((sum, { count }) => sum + count, 0);
  const placed = low.reduce((sum, bin) => sum + bin.placed.count, 0);
  if (total === 0) return "Placed students by CGPA";
  return `Below a CGPA of ${LOW_CGPA}, ${total < SMALLEST_SHARE ? `${placed} of ${total}` : percent(placed / total)} are placed`;
}

/** Names the branch with the lowest share, if there are two that are large enough to compare. */
export function sayBranches({ byBranch }: Pick<SeasonView, "byBranch">): string {
  const large = byBranch.filter(({ steps }) => steps.STUDENTS.count >= SMALLEST_SHARE);
  if (large.length < 2) return "Placed students by branch";
  const shareIn = ({ steps }: (typeof large)[number]) => steps.PLACED.count / steps.STUDENTS.count;
  const lowest = large.reduce((low, row) => (shareIn(row) < shareIn(low) ? row : low));
  return `${lowest.branch === "UNKNOWN" ? "Students without a branch have" : `${lowest.branch} has`} the lowest share placed`;
}

export function sayHires({ hires }: Pick<SeasonView, "hires">): string {
  const total = hires.reduce((sum, { count }) => sum + count, 0);
  if (total === 0) return "No company has hired yet";
  if (hires.length <= 3) return `${hires.length} ${hires.length === 1 ? "company" : "companies"} made all ${total} hires`;
  const top = hires.slice(0, 3).reduce((sum, { count }) => sum + count, 0);
  return `Three companies made ${top} of ${total} hires`;
}

export const cgpaRange = ({ from, to }: { from: number | null; to: number | null }): string =>
  from === null ? `Under ${to}` : to === null ? `${from} and up` : `${from} to ${to}`;
export const packageRange = ({ from, to }: { from: number; to: number | null }): string => (to === null ? `${from} and up` : `${from} to ${to}`);

/** In points of a percentage, such as "-2 points". */
export function sayPoints(part: number): string {
  const points = Math.round(part * 1000) / 10;
  return `${points > 0 ? "+" : ""}${points} ${Math.abs(points) === 1 ? "point" : "points"}`;
}
