import { Table } from "@/components/ui/Table";

export interface CompareRow {
  name: string;
  /** Core, must or nice, for a requirement. */
  level: string | null;
  cells: { text: string; quote: string | null }[];
  isSame: boolean;
}

/** Two or three students side by side. */
export function CompareTable({ names, rows }: { names: string[]; rows: CompareRow[] }) {
  return (
    <div className="[&_table]:table-fixed [&_td]:wrap-anywhere [&_th]:wrap-anywhere">
      <Table caption={`Compare ${names.join(", ")}`}>
        <thead>
          <tr>
            <td />
            {names.map((name, index) => (
              <th key={index} scope="col" className="text-body! font-semibold! text-ink!">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, level, cells, isSame }, index) => (
            <tr key={index}>
              <th scope="row">
                {name} <span className="text-soft text-small">{[level, isSame && "same"].filter(Boolean).join(", ")}</span>
              </th>
              {cells.map(({ text, quote }, column) => (
                <td key={column}>
                  {text}
                  {quote && <p className="text-soft text-small">&quot;{quote}&quot;</p>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
