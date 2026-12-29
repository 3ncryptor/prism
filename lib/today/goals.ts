import type { Goals } from "@/lib/schemas/goals";
import type { TodayKpis } from "@/lib/today/kpis";

export interface GoalProgress {
  goal: number;
  isMet: boolean;
  /** From 0 to 1, for a bar. */
  part: number;
}

/** For these two, less is better. */
const FEWER: ReadonlySet<keyof Goals> = new Set(["neverShortlisted", "daysToShortlist"]);

/** The value that a goal is compared with. Null when there is nothing to measure. */
export function measured(kpis: TodayKpis, name: keyof Goals): number | null {
  if (name !== "placed") return kpis[name]?.value ?? null;
  return kpis.placed.of > 0 ? (kpis.placed.value / kpis.placed.of) * 100 : null;
}

export function progressTo(kpis: TodayKpis, goals: Goals, name: keyof Goals): GoalProgress | null {
  const goal = goals[name];
  const value = measured(kpis, name);
  if (goal === null || value === null) return null;
  if (FEWER.has(name)) return { goal, isMet: value <= goal, part: value <= goal ? 1 : goal / value };
  return { goal, isMet: value >= goal, part: Math.min(1, value / goal) };
}
