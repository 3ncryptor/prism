import { isGood } from "@/lib/results/losses";
import type { Group, Run } from "@/lib/schemas/run";
import { hasReached, STOP_REASONS, type StopReason } from "@/lib/schemas/shortlist";
import type { CountedEntry } from "@/lib/today/kpis";

export interface JobFigures {
  /** Null before the first finished run. */
  matches: { good: number; eligible: number } | null;
  sent: number;
  offers: number;
}

export interface StopCount {
  reason: StopReason;
  students: number;
}

export function jobFigures(run: Pick<Run, "groups"> | undefined, entries: readonly CountedEntry[]): JobFigures {
  const counts = Object.entries(run?.groups ?? {}) as [Group, number][];
  const sum = (isCounted: (group: Group) => boolean) => counts.reduce((total, [group, count]) => (isCounted(group) ? total + count : total), 0);
  return {
    matches: counts.length > 0 ? { good: sum(isGood), eligible: sum((group) => group !== "NOT_ELIGIBLE") } : null,
    sent: entries.filter((entry) => hasReached(entry, "SENT")).length,
    offers: entries.filter((entry) => hasReached(entry, "OFFER")).length,
  };
}

/** The most frequent first. Reasons that never happened are left out. */
export function countStops(entries: readonly CountedEntry[]): StopCount[] {
  return STOP_REASONS.map((reason) => ({ reason, students: entries.filter(({ stoppedBy }) => stoppedBy === reason).length }))
    .filter(({ students }) => students > 0)
    .sort((a, b) => b.students - a.students);
}
