import { Table } from "@/components/ui/Table";
import styles from "./CompareTable.module.css";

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
    <div className={styles.compare}>
      <Table caption={`Compare ${names.join(", ")}`}>
        <thead>
          <tr>
            <td />
            {names.map((name, index) => (
              <th key={index} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, level, cells, isSame }, index) => (
            <tr key={index}>
              <th scope="row">
                {name} <span className="muted small">{[level, isSame && "same"].filter(Boolean).join(", ")}</span>
              </th>
              {cells.map(({ text, quote }, column) => (
                <td key={column}>
                  {text}
                  {quote && <p className="muted small">&quot;{quote}&quot;</p>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
