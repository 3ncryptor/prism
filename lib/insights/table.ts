import { BRANCHES } from "@/lib/config/branches";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { CGPA_BANDS } from "@/lib/insights/bands";
import { NONE, type Counted, type Split } from "@/lib/insights/measures";
import { UNKNOWN } from "@/lib/insights/records";
import { shareOf, type Share } from "@/lib/insights/share";
import { GROUPS } from "@/lib/schemas/run";
import { STAGES, STOP_REASONS } from "@/lib/schemas/shortlist";

const MOST_ROWS = 50;
const MOST_COLUMNS = 30;

export interface TablePart {
  key: string;
  /** Everything in this row or column. */
  total: Share;
}

export interface Table {
  rows: TablePart[];
  columns: TablePart[];
  /** cells[row][column] */
  cells: Share[][];
  total: Share;
  /** One student can be in several rows or columns, so these don't add up to the total. */
  overlaps: { rows: boolean; columns: boolean };
  /** Smaller parts that did not fit. The totals include them. */
  leftOut: { rows: number; columns: number };
}

/** `null` stands for the whole row, the whole column, or both. */
export interface Cell {
  row: string | null;
  column: string | null;
}

export type Only = Partial<Record<Split, string[]>>;
export const keepOnly = (all: readonly Counted[], only: Only): Counted[] => {
  const wanted = Object.entries(only) as [Split, string[]][];
  return all.filter(({ parts }) => wanted.every(([split, values]) => parts[split]?.some((part) => values.includes(part)) ?? false));
};

export function buildTable(all: readonly Counted[], rowSplit: Split, columnSplit: Split | null): Table {
  const rows = partsOf(all, rowSplit, MOST_ROWS);
  const columns = columnSplit ? partsOf(all, columnSplit, MOST_COLUMNS) : { shown: [], leftOut: 0, overlaps: false };
  return {
    rows: rows.shown.map(({ key, inside }) => ({ key, total: count(inside) })),
    columns: columns.shown.map(({ key, inside }) => ({ key, total: count(inside) })),
    cells: rows.shown.map(({ inside }) => {
      const byColumn = columnSplit ? groupByPart(inside, columnSplit) : new Map<string, Counted[]>();
      return columns.shown.map(({ key }) => count(byColumn.get(key) ?? []));
    }),
    total: count(all),
    overlaps: { rows: rows.overlaps, columns: columns.overlaps },
    leftOut: { rows: rows.leftOut, columns: columns.leftOut },
  };
}

/** Exactly what `buildTable` counted in this cell. */
export function openCell(all: readonly Counted[], rowSplit: Split, columnSplit: Split | null, { row, column }: Cell): Counted[] {
  return keepOnly(all, { ...(row !== null && { [rowSplit]: [row] }), ...(column !== null && columnSplit && { [columnSplit]: [column] }) });
}

const count = (all: readonly Counted[]): Share => shareOf(all.filter(({ isMatch }) => isMatch).length, all.length);

function groupByPart(all: readonly Counted[], split: Split): Map<string, Counted[]> {
  const pairs = all.flatMap((one) => (one.parts[split] ?? []).map((key) => ({ key, one })));
  return new Map([...Map.groupBy(pairs, ({ key }) => key)].map(([key, found]) => [key, found.map(({ one }) => one)]));
}

/** Parts with an order of their own keep it, months go by time, and others come largest first. */
const ORDER: Partial<Record<Split, readonly string[]>> = {
  BRANCH: Object.keys(BRANCHES),
  CGPA: CGPA_BANDS,
  ROLE: Object.keys(RESUME_ROLES),
  GROUP: [...GROUPS, "OTHERS"],
  STAGE: ["NOT_LISTED", "NOT_SENT", ...STAGES],
  REASON: STOP_REASONS,
};

function partsOf(all: readonly Counted[], split: Split, most: number) {
  const order = ORDER[split] ?? [];
  const place = (key: string) => (key === UNKNOWN || key === NONE ? Infinity : order.includes(key) ? order.indexOf(key) : order.length);
  const parts = [...groupByPart(all, split)].map(([key, inside]) => ({ key, inside, place: place(key) }));
  const bySize = parts.toSorted((a, b) => b.inside.length - a.inside.length || a.key.localeCompare(b.key));
  const shown = bySize.slice(0, most).sort((a, b) => {
    if (a.place !== b.place) return a.place < b.place ? -1 : 1;
    return split === "MONTH" ? a.key.localeCompare(b.key) : b.inside.length - a.inside.length || a.key.localeCompare(b.key);
  });
  return { shown, leftOut: parts.length - shown.length, overlaps: all.some(({ parts: own }) => (own[split]?.length ?? 0) > 1) };
}
