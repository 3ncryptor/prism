import { sortBranches } from "@/lib/insights/bands";
import { firstAcceptances, moveYears } from "@/lib/insights/funnel";
import { splitChange } from "@/lib/insights/mixAndRate";
import { countedStudents, UNKNOWN, type SeasonRecords } from "@/lib/insights/records";
import { shareOf, type Share } from "@/lib/insights/share";

export interface SeasonChange {
  previous: number;
  /** Both seasons are counted up to this day of their year. */
  asOf: string;
  before: Share;
  after: Share;
  /** Points of the change, from -1 to 1. `mix` + `rate` is exactly the whole change. */
  mix: number;
  rate: number;
  parts: { branch: string; mix: number; rate: number; before: Share; after: Share }[];
}

/** "Why did it change?", by branch. This is arithmetic, not a guess. Null when either season has nobody. */
export function compareSeasons(records: SeasonRecords, earlier: SeasonRecords, today: string): SeasonChange | null {
  if (typeof records.season !== "number" || typeof earlier.season !== "number") return null;
  const after = placedByBranch(records, today);
  const before = placedByBranch(earlier, moveYears(today, earlier.season - records.season));
  const change = splitChange(before, after);
  if (!change) return null;

  const shareIn = (parts: typeof after, name: string) => {
    const part = parts.find((one) => one.name === name);
    return shareOf(part?.count ?? 0, part?.total ?? 0);
  };
  const overall = (parts: typeof after) => shareOf(sumOf(parts, "count"), sumOf(parts, "total"));
  const partOf = new Map(change.parts.map((part) => [part.name, part]));
  return {
    previous: earlier.season,
    asOf: today,
    before: overall(before),
    after: overall(after),
    mix: change.mix,
    rate: change.rate,
    parts: sortBranches(partOf.keys()).map((branch) => ({
      branch, mix: partOf.get(branch)?.mix ?? 0, rate: partOf.get(branch)?.rate ?? 0, before: shareIn(before, branch), after: shareIn(after, branch),
    })),
  };
}

function placedByBranch(records: SeasonRecords, lastDay: string) {
  const accepted = firstAcceptances(records.entries);
  const byBranch = Map.groupBy(countedStudents(records), ({ branch }) => branch ?? UNKNOWN);
  return [...byBranch].map(([name, students]) => ({
    name,
    total: students.length,
    count: students.filter(({ id }) => (accepted.get(id) ?? "9999") <= lastDay).length,
  }));
}

const sumOf = (parts: readonly { count: number; total: number }[], field: "count" | "total") => parts.reduce((all, part) => all + part[field], 0);
