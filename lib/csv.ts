import { toCsvCell } from "@/lib/export/csvCell";

type Cell = string | number | null | undefined;

/** Excel reads a file as UTF-8 only when it starts with this mark. */
const BYTE_ORDER_MARK = "\uFEFF";

/** The first row holds the headings. Cells that a spreadsheet would run are made plain text. */
export function toCsv(rows: Cell[][]): string {
  return BYTE_ORDER_MARK + rows.map((row) => `${row.map(toCsvCell).join(",")}\r\n`).join("");
}

/** A file to save. `name` must be plain letters, digits and hyphens. */
export function csvResponse(name: string, rows: Cell[][]): Response {
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
