import { ShortlistButton } from "@/app/admin/jobs/[id]/results/_components/ShortlistButton";
import { ConfidenceChip } from "@/components/shared/ConfidenceChip";
import { ProofSquares } from "@/components/shared/ProofSquares";
import { Table } from "@/components/ui/Table";
import { coreWords } from "@/lib/results/words";
import type { ResultRow } from "@/lib/services/resultService";
import styles from "./ResultsTable.module.css";

export const MAX_COMPARED = 3;

interface ListProps {
  rows: ResultRow[];
  isListed: (studentId: string) => boolean;
  onToggleListed: (studentId: string) => void;
  onOpen: (studentId: string) => void;
}

interface ResultsTableProps extends ListProps {
  caption: string;
  ticked: string[];
  onTick: (studentId: string) => void;
}

const factsOf = ({ branch, cgpa }: ResultRow) => [branch, cgpa === null ? "CGPA not known" : cgpa.toFixed(1)].filter(Boolean).join(", ");

/** One group, best first. */
export function ResultsTable({ caption, rows, isListed, onToggleListed, onOpen, ticked, onTick }: ResultsTableProps) {
  return (
    <div className={styles.results}>
      <Table caption={caption} stacks>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Compare</span>
            </th>
            <th scope="col">Student</th>
            <th scope="col">Proof of each requirement</th>
            <th scope="col">Confidence</th>
            <th scope="col">Best proof</th>
            <th scope="col">
              <span className="visually-hidden">Shortlist</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { studentId, name, position, role, core, marks, confidence, proof, isWaiting } = row;
            return (
              <tr key={studentId} data-student={studentId}>
                <td className={styles.tick}>
                  <input
                    type="checkbox"
                    aria-label={`Compare ${name}`}
                    checked={ticked.includes(studentId)}
                    disabled={ticked.length >= MAX_COMPARED && !ticked.includes(studentId)}
                    onChange={() => onTick(studentId)}
                  />
                </td>
                <th scope="row">
                  <div className={styles.name}>
                    <span className={styles.position}>{position}</span>
                    <span>
                      <button type="button" className={styles.open} data-open onClick={() => onOpen(studentId)}>
                        {name}
                      </button>
                      <span className="block text-small font-normal text-soft">
                        {[factsOf(row), role && `${role} resume`].filter(Boolean).join(". ")}
                      </span>
                    </span>
                  </div>
                </th>
                <td>
                  <ProofSquares marks={marks} />
                  {core && <span className="block text-small text-soft">Core: {coreWords(core)}</span>}
                </td>
                <td data-label="Confidence">
                  {isWaiting ? <span className="muted">Not read yet</span> : confidence && <ConfidenceChip level={confidence} />}
                </td>
                <td className={`muted ${styles.proof}`}>{proof && `"${proof}"`}</td>
                <td className={styles.add}>
                  <ShortlistButton name={name} isListed={isListed(studentId)} onToggle={() => onToggleListed(studentId)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </div>
  );
}

/** Students a rule shut out, with the rule. Nobody marked their resumes. */
export function NotEligibleTable({ rows, isListed, onToggleListed, onOpen }: ListProps) {
  return (
    <div className={styles.results}>
      <Table caption="Not eligible">
        <thead>
          <tr>
            <th scope="col">Student</th>
            <th scope="col">This job asks for</th>
            <th scope="col">
              <span className="visually-hidden">Shortlist</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.studentId} data-student={row.studentId}>
              <th scope="row">
                <button type="button" className={styles.open} data-open onClick={() => onOpen(row.studentId)}>
                  {row.name}
                </button>
                <span className="block text-small font-normal text-soft">{factsOf(row)}</span>
              </th>
              <td>{row.failed.join(" and ")}</td>
              <td className={styles.add}>
                <ShortlistButton name={row.name} isListed={isListed(row.studentId)} onToggle={() => onToggleListed(row.studentId)} />
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

interface NarrowListProps extends Pick<ListProps, "rows" | "isListed" | "onOpen"> {
  current: string;
}

/** The same students beside the one that is open. */
export function NarrowList({ rows, isListed, onOpen, current }: NarrowListProps) {
  return (
    <ol className="grid gap-1">
      {rows.map((row) => (
        <li key={row.studentId} data-student={row.studentId}>
          <button
            type="button"
            data-open
            aria-current={row.studentId === current ? "true" : undefined}
            onClick={() => onOpen(row.studentId)}
            className="grid w-full grid-cols-[1.4rem_minmax(0,1fr)] gap-2 rounded-lg px-2 py-2 text-left leading-5 -outline-offset-2 hover:bg-hover aria-[current]:bg-selected"
          >
            <span className="text-soft tabular-nums">{row.position}</span>
            <span className="[overflow-wrap:anywhere]">
              <span className="font-medium">{row.name}</span>
              <span className="block text-small text-soft">
                {factsOf(row)}
                {isListed(row.studentId) && ". On the shortlist"}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
