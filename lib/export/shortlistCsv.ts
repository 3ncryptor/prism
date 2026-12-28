import { toCsvCell } from "@/lib/export/csvCell";
import { CONFIDENCE_NAMES, coreWords, GROUP_NAMES } from "@/lib/results/words";
import type { ShortlistRow } from "@/lib/services/shortlistService";

/** What the shortlist shows of a student, in the words of the screen. */
export interface ShortlistCells {
  student: string;
  email: string;
  group: string;
  core: string;
  confidence: string;
  note: string;
  reason: string;
}

export const SHORTLIST_HEADINGS: Record<keyof ShortlistCells, string> = {
  student: "Student",
  email: "Email",
  group: "Group",
  core: "Core",
  confidence: "Confidence",
  note: "Note",
  reason: "Why added",
};

/** The screen, the printed page and the CSV take their words from here, so they can't differ. */
export function toCells({ name, email, group, core, confidence, note, overrideReason }: ShortlistRow): ShortlistCells {
  return {
    student: name,
    email,
    group: group ? GROUP_NAMES[group] : "No result",
    core: core ? coreWords(core) : "",
    confidence: confidence ? CONFIDENCE_NAMES[confidence] : "",
    note,
    reason: overrideReason ?? "",
  };
}

// Without it, Excel reads names with accents or in other scripts wrongly.
const BYTE_ORDER_MARK = "\uFEFF";

export function toShortlistCsv(rows: ShortlistRow[]): string {
  const columns = Object.keys(SHORTLIST_HEADINGS) as (keyof ShortlistCells)[];
  const lines = [columns.map((column) => SHORTLIST_HEADINGS[column]), ...rows.map(toCells).map((cells) => columns.map((column) => cells[column]))];
  return BYTE_ORDER_MARK + lines.map((line) => `${line.map(toCsvCell).join(",")}\r\n`).join("");
}
