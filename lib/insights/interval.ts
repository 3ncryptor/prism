/** The likely range of a share, as Insights shows it. Spec: buildPlan.md section 8.6. */

const Z_95 = 1.959964;

export interface Range {
  low: number;
  high: number;
}

/** 95% range of a share (Wilson). With 2 of 2 it says 34% to 100%, where a plain "100%" would mislead. */
export function likelyRange(count: number, total: number): Range {
  if (!Number.isInteger(count) || !Number.isInteger(total) || count < 0 || count > total) {
    throw new RangeError("count must be a whole number from 0 to total");
  }
  if (total === 0) return { low: 0, high: 1 };
  const share = count / total;
  const z2 = Z_95 ** 2;
  const middle = (share + z2 / (2 * total)) / (1 + z2 / total);
  const reach = (Z_95 / (1 + z2 / total)) * Math.sqrt((share * (1 - share)) / total + z2 / (4 * total ** 2));
  // Rounding can put the end a hair past 0 or 1.
  return { low: count === 0 ? 0 : middle - reach, high: count === total ? 1 : middle + reach };
}
