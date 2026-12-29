import { readFilter } from "@/lib/insights/filterAddress";
import { readQuestion, SPLIT_WORDS } from "@/lib/insights/questionWords";
import { csvResponse } from "@/lib/csv";
import { officerRoute } from "@/lib/http/apiRoute";
import type { Share } from "@/lib/insights/share";
import { explore, type ExploreTable } from "@/lib/services/exploreService";

/** The table of Explore as a file, from the same address as the page. */
export const GET = officerRoute(async ({ request }) => {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const question = readQuestion(params, readFilter(params));
  const { rows, columns, cells, total } = (await explore(question)) as ExploreTable;
  const isCount = question.show === "ALL";
  // Two columns for a share, so that a spreadsheet can count with them.
  const head = (label: string) => (isCount ? [label] : [label, `${label}, of`]);
  const say = ({ count, total: all }: Share) => (isCount ? [count] : [count, all]);
  return csvResponse("prism-table", [
    [SPLIT_WORDS[question.rows], ...columns.flatMap(({ label }) => head(label)), ...head("All")],
    ...rows.map((row, index) => [row.label, ...cells[index].flatMap(say), ...say(row.total)]),
    ["All", ...columns.flatMap((column) => say(column.total)), ...say(total)],
  ]);
});
