import { likelyRange, type Range } from "@/lib/insights/interval";

/** Under 10, one person changes a percentage by more than 10 points. The count says more. */
export const SMALLEST_SHARE = 10;

export interface Share {
  count: number;
  total: number;
  /** 0 to 1. Null when `total` is too small for a percentage. */
  share: number | null;
  /** Where the true share most likely is (95%). */
  range: Range | null;
}

export function shareOf(count: number, total: number): Share {
  if (total < SMALLEST_SHARE) return { count, total, share: null, range: null };
  return { count, total, share: count / total, range: likelyRange(count, total) };
}

/** People behind a number. The number is always the length of the list. */
export interface People {
  count: number;
  studentIds: string[];
}
export const peopleIn = (studentIds: string[]): People => ({ count: studentIds.length, studentIds });
