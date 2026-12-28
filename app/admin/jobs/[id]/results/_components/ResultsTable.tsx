import { ConfidenceChip } from "@/components/shared/ConfidenceChip";
import { Icon } from "@/components/ui/Icon";
import { Table } from "@/components/ui/Table";
import { coreWords } from "@/lib/results/words";
import type { ResultRow } from "@/lib/services/resultService";
import styles from "./ResultsTable.module.css";

export const MAX_COMPARED = 3;

interface ListProps {
  rows: ResultRow[];
  isListed: (studentId: string) => boolean;
  onOpen: (studentId: string) => void;
}

interface ResultsTableProps extends ListProps {
  caption: string;
  ticked: string[];
  onTick: (studentId: string) => void;
}

function OnShortlist() {
  return (
    <span className={styles.listed} title="On the shortlist">
      <Icon name="tick" />
      <span className="visually-hidden">On the shortlist</span>
    </span>
  );
}

/** One group, best first. */
export function ResultsTable({ caption, rows, isListed, onOpen, ticked, onTick }: ResultsTableProps) {
  return (
    <div className={styles.results}>
      <Table caption={caption} stacks>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Compare</span>
            </th>
            <th scope="col">Student</th>
            <th scope="col">Resume</th>
            <th scope="col">Core</th>
            <th scope="col">Confidence</th>
            <th scope="col">Best proof</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ studentId, name, position, role, core, confidence, proof, isWaiting }) => (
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
                  <button type="button" className={styles.open} data-open onClick={() => onOpen(studentId)}>
                    {name}
                  </button>
                  {isListed(studentId) && <OnShortlist />}
                </div>
              </th>
              <td data-label="Resume">{role}</td>
              <td data-label="Core" className={styles.core}>{core && coreWords(core)}</td>
              <td data-label="Confidence">
                {isWaiting ? <span className="muted">Not read yet</span> : confidence && <ConfidenceChip level={confidence} />}
              </td>
              <td className={`muted ${styles.proof}`}>{proof && `"${proof}"`}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

/** Students a rule shut out, with the rule. Nobody marked their resumes. */
export function NotEligibleTable({ rows, isListed, onOpen }: ListProps) {
  return (
    <div className={styles.results}>
      <Table caption="Not eligible">
        <thead>
          <tr>
            <th scope="col">Student</th>
            <th scope="col">This job asks for</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ studentId, name, failed }) => (
            <tr key={studentId} data-student={studentId}>
              <th scope="row">
                <button type="button" className={styles.open} data-open onClick={() => onOpen(studentId)}>
                  {name}
                </button>
                {isListed(studentId) && <OnShortlist />}
              </th>
              <td>{failed.join(" and ")}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

/** The same students beside the one that is open. */
export function NarrowList({ rows, isListed, onOpen, current }: ListProps & { current: string }) {
  return (
    <ol className={styles.narrow}>
      {rows.map(({ studentId, name, position, core }) => (
        <li key={studentId} data-student={studentId}>
          <button type="button" data-open aria-current={studentId === current ? "true" : undefined} onClick={() => onOpen(studentId)}>
            <span className="muted">{position}</span>
            <span>
              {name}
              {isListed(studentId) && <OnShortlist />}
            </span>
            <span className="muted">{core && `${core.used} of ${core.total}`}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
