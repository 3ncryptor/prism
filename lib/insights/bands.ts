import { BRANCHES } from "@/lib/config/branches";
import { UNKNOWN } from "@/lib/insights/records";

/** The CGPA bands of every Insights page. Each starts where the one before ends. */
export const CGPA_BANDS = ["UNDER_6_5", "6_5_TO_7_5", "7_5_TO_8_5", "8_5_AND_UP"] as const;
const BAND_STARTS = [6.5, 7.5, 8.5];
export const CGPA_BAND_NAMES: Record<(typeof CGPA_BANDS)[number], string> = {
  UNDER_6_5: "Under 6.5",
  "6_5_TO_7_5": "6.5 to 7.5",
  "7_5_TO_8_5": "7.5 to 8.5",
  "8_5_AND_UP": "8.5 and up",
};

export const cgpaBand = (cgpa: number): (typeof CGPA_BANDS)[number] => CGPA_BANDS[BAND_STARTS.filter((start) => cgpa >= start).length];

/** Known branches first, then others by name, and those without one last. */
export function sortBranches(branches: Iterable<string>): string[] {
  const known = Object.keys(BRANCHES);
  const place = (branch: string) => (branch === UNKNOWN ? known.length + 1 : known.includes(branch) ? known.indexOf(branch) : known.length);
  return [...new Set(branches)].sort((a, b) => place(a) - place(b) || a.localeCompare(b));
}
