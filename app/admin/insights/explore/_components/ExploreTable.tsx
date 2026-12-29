import { CellButton } from "@/app/admin/insights/explore/_components/CellButton";
import { SPLIT_WORDS } from "@/lib/insights/questionWords";
import { percent } from "@/app/admin/insights/_components/overviewWords";
import { Table } from "@/components/ui/Table";
import type { Share } from "@/lib/insights/share";
import type { Question } from "@/lib/schemas/insights";
import type { ExploreTable as ExploreTableView } from "@/lib/services/exploreService";

const MOST_SHADE = 60;

/** A plain count, or "12 of 40". The shade follows the share, or the size when everything is counted. */
export function ExploreTable({ table, question }: { table: ExploreTableView; question: Question }) {
  const isCount = question.show === "ALL";
  const most = Math.max(1, ...table.cells.flat().map(({ total }) => total));
  const say = ({ count, total }: Share) => (isCount || total === 0 ? `${count}` : `${count} of ${total}`);
  const shade = ({ count, total }: Share) => {
    const part = total === 0 ? 0 : isCount ? total / most : count / total;
    return { background: `color-mix(in oklab, var(--data-3) ${Math.round(part * MOST_SHADE)}%, transparent)` };
  };
  const { rows, columns, cells, total, overlaps, leftOut } = table;
  const notes = [
    !isCount && "Darker means a larger share.",
    (overlaps.rows || overlaps.columns) && "One student can be in more than one line, so the lines do not add up to the total.",
    leftOut.rows > 0 && `${leftOut.rows} smaller rows are left out. The totals count them.`,
    leftOut.columns > 0 && `${leftOut.columns} smaller columns are left out. The totals count them.`,
  ].filter(Boolean);

  return (
    <>
      <Table caption="The answer as a table">
        <thead>
          <tr>
            <th scope="col">{SPLIT_WORDS[question.rows]}</th>
            {columns.map(({ key, label }) => (
              <th key={key} scope="col" data-number className="whitespace-nowrap">
                {label}
              </th>
            ))}
            <th scope="col" data-number>
              All
            </th>
            {!isCount && (
              <th scope="col" data-number>
                Share
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.key}>
              <th scope="row" className="align-middle!">
                {row.label}
              </th>
              {columns.map((column, at) => (
                <td key={column.key} data-number className="p-0! align-middle!" style={shade(cells[index][at])}>
                  <CellButton question={question} cell={{ row: row.key, column: column.key }} title={`${row.label}, ${column.label}`}>
                    {say(cells[index][at])}
                  </CellButton>
                </td>
              ))}
              <td data-number className="p-0! align-middle!">
                <CellButton question={question} cell={{ row: row.key, column: null }} title={row.label}>
                  {say(row.total)}
                </CellButton>
              </td>
              {!isCount && (
                <td data-number className="align-middle!">
                  {row.total.share === null ? <span className="text-soft">Too few</span> : percent(row.total.share)}
                </td>
              )}
            </tr>
          ))}
          <tr>
            <th scope="row" className="align-middle!">
              All
            </th>
            {columns.map((column) => (
              <td key={column.key} data-number className="p-0! align-middle!">
                <CellButton question={question} cell={{ row: null, column: column.key }} title={column.label}>
                  {say(column.total)}
                </CellButton>
              </td>
            ))}
            <td data-number className="p-0! align-middle!">
              <CellButton question={question} cell={{ row: null, column: null }} title="All">
                {say(total)}
              </CellButton>
            </td>
            {!isCount && (
              <td data-number className="align-middle!">
                {total.share === null ? <span className="text-soft">Too few</span> : percent(total.share)}
              </td>
            )}
          </tr>
        </tbody>
      </Table>
      {notes.length > 0 && <p className="mt-2 text-small text-soft">{notes.join(" ")}</p>}
    </>
  );
}
