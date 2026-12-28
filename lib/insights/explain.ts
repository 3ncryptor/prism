/**
 * "Explain": what sets a selected group apart from everyone else. Spec: buildPlan.md section 8.6.
 *
 * It finds differences, not causes, so the strongest word it uses is "likely".
 */

/** One thing we know about a person or an entry, such as { branch: "ECE" }. Null: not known. */
export type Facts = Record<string, string | null>;

export type Verdict = "LIKELY" | "UNCLEAR" | "NO";

export interface Difference {
  fact: string;
  value: string;
  inGroup: { count: number; total: number };
  inOthers: { count: number; total: number };
  verdict: Verdict;
}

/** With fewer, no difference could be told from luck. */
export const SMALLEST_GROUP = 5;
const LARGE = 0.1; // ten points
const FALSE_ALARMS = 0.05; // the share of "likely" that may be luck
const WEAK_SIGN = 0.2;
const VERDICTS: readonly Verdict[] = ["LIKELY", "UNCLEAR", "NO"];

/**
 * Compares every value of every fact. Someone whose fact is unknown is left out of that comparison only.
 * Null when either side is too small.
 */
export function explain(group: readonly Facts[], others: readonly Facts[]): Difference[] | null {
  if (group.length < SMALLEST_GROUP || others.length < SMALLEST_GROUP) return null;
  const everyone = [...group, ...others];
  const facts = [...new Set(everyone.flatMap((one) => Object.keys(one)))];
  const compared = facts.flatMap((fact) => compareFact(fact, group, others, everyone));
  const adjusted = adjustForMany(compared.map(({ chance }) => chance));
  return compared
    .map(({ chance, ...difference }, index) => ({ ...difference, chance, verdict: judge(difference, adjusted[index]) }))
    .toSorted((a, b) => VERDICTS.indexOf(a.verdict) - VERDICTS.indexOf(b.verdict) || a.chance - b.chance)
    .map(({ fact, value, inGroup, inOthers, verdict }) => ({ fact, value, inGroup, inOthers, verdict }));
}

type Compared = Omit<Difference, "verdict"> & { chance: number };

function compareFact(fact: string, group: readonly Facts[], others: readonly Facts[], everyone: readonly Facts[]): Compared[] {
  const isKnown = (one: Facts) => (one[fact] ?? null) !== null;
  const values = [...new Set(everyone.filter(isKnown).map((one) => one[fact] as string))];
  if (values.length < 2) return [];
  const totals = [group.filter(isKnown).length, others.filter(isKnown).length] as const;
  if (Math.min(...totals) < SMALLEST_GROUP) return [];
  // Two values say the same thing twice: "yes" for 30% is "no" for 70%.
  const shown = values.length === 2 ? values.toSorted().slice(-1) : values;
  return shown.map((value) => {
    const counts = [group, others].map((side) => side.filter((one) => one[fact] === value).length);
    return {
      fact,
      value,
      inGroup: { count: counts[0], total: totals[0] },
      inOthers: { count: counts[1], total: totals[1] },
      chance: chanceOfLuck(counts[0], totals[0], counts[1], totals[1]),
    };
  });
}

function judge({ inGroup, inOthers }: Pick<Difference, "inGroup" | "inOthers">, chance: number): Verdict {
  const gap = Math.abs(inGroup.count / inGroup.total - inOthers.count / inOthers.total);
  if (gap < LARGE) return "NO";
  if (chance <= FALSE_ALARMS) return "LIKELY";
  return chance <= WEAK_SIGN ? "UNCLEAR" : "NO";
}

/**
 * The chance of a difference at least this large if both sides were really the same (Fisher's exact test,
 * two-sided). It stays right for small groups, where the usual formula does not.
 */
export function chanceOfLuck(countA: number, totalA: number, countB: number, totalB: number): number {
  const all = totalA + totalB;
  const found = countA + countB;
  const logChance = (inA: number) =>
    logChoose(totalA, inA) + logChoose(totalB, found - inA) - logChoose(all, found);
  const seen = logChance(countA);
  let chance = 0;
  for (let inA = Math.max(0, found - totalB); inA <= Math.min(found, totalA); inA += 1) {
    const log = logChance(inA);
    if (log <= seen + 1e-7) chance += Math.exp(log); // equal ones count, whatever the rounding
  }
  return Math.min(1, chance);
}

/** Looking at 30 facts finds something by luck alone. This raises each chance to allow for it (Benjamini-Hochberg). */
export function adjustForMany(chances: readonly number[]): number[] {
  const order = chances.map((_, index) => index).toSorted((a, b) => chances[b] - chances[a]);
  const adjusted = new Array<number>(chances.length);
  order.reduce((smallest, index, place) => {
    const next = Math.min(smallest, (chances[index] * chances.length) / (chances.length - place));
    adjusted[index] = next;
    return next;
  }, 1);
  return adjusted;
}

const logFactorials = [0];
function logFactorial(number: number): number {
  for (let next = logFactorials.length; next <= number; next += 1) logFactorials.push(logFactorials[next - 1] + Math.log(next));
  return logFactorials[number];
}
const logChoose = (all: number, some: number) => logFactorial(all) - logFactorial(some) - logFactorial(all - some);
