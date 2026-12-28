/** Splits a change between two seasons into its two causes. Spec: buildPlan.md section 8.6. */

export interface Part {
  name: string;
  total: number;
  /** Of the total, such as those placed. */
  count: number;
}

export interface PartChange {
  name: string;
  /** From this part being a larger or smaller share of the batch. */
  mix: number;
  /** From this part doing better or worse than before. */
  rate: number;
}

export interface Change {
  before: number;
  after: number;
  mix: number;
  rate: number;
  parts: PartChange[];
}

/**
 * mix + rate is exactly the whole change. Each cause is measured at the average of both seasons, so the
 * answer is the same whichever season comes first.
 */
export function splitChange(before: readonly Part[], after: readonly Part[]): Change | null {
  const totals = [sum(before, "total"), sum(after, "total")] as const;
  if (totals[0] === 0 || totals[1] === 0) return null;
  const overall = [sum(before, "count") / totals[0], sum(after, "count") / totals[1]] as const;

  const names = [...new Set([...after, ...before].map(({ name }) => name))];
  const parts = names.map((name) => {
    const was = before.find((part) => part.name === name);
    const is = after.find((part) => part.name === name);
    const weights = [(was?.total ?? 0) / totals[0], (is?.total ?? 0) / totals[1]] as const;
    // A part that is missing in one season can't have changed its rate.
    const rates = [rateOf(was) ?? rateOf(is) ?? 0, rateOf(is) ?? rateOf(was) ?? 0] as const;
    const averageOverall = (overall[0] + overall[1]) / 2;
    return {
      name,
      // Against the overall rate: more students from a weak branch is what lowers the result.
      mix: (weights[1] - weights[0]) * ((rates[0] + rates[1]) / 2 - averageOverall),
      rate: (rates[1] - rates[0]) * ((weights[0] + weights[1]) / 2),
    };
  });
  return {
    before: overall[0],
    after: overall[1],
    mix: parts.reduce((all, { mix }) => all + mix, 0),
    rate: parts.reduce((all, { rate }) => all + rate, 0),
    parts,
  };
}

const rateOf = (part: Part | undefined) => (part && part.total > 0 ? part.count / part.total : null);
const sum = (parts: readonly Part[], field: "total" | "count") => parts.reduce((all, part) => all + part[field], 0);
