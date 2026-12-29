import { ShortlistButton } from "@/app/admin/jobs/[id]/results/_components/ShortlistButton";
import { ConfidenceChip } from "@/components/shared/ConfidenceChip";
import { ProofSquares } from "@/components/shared/ProofSquares";
import { Table } from "@/components/ui/Table";
import { coreWords } from "@/lib/results/words";
import type { ResultRow } from "@/lib/services/resultService";

export const MAX_COMPARED = 3;

/** The table's own styles come from a file, which wins over classes, so a few need "!". */
const RESULTS = "mt-4 [&_:is(td,th)]:align-middle! [&_tbody_tr:hover]:bg-hover max-sm:[&_tr]:relative";
const OPEN = "text-left font-semibold [overflow-wrap:anywhere] underline-offset-3 hover:underline max-sm:min-h-8";
const ADD = "w-10 max-sm:absolute max-sm:right-0 max-sm:bottom-2 max-sm:w-auto";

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
    <div className={RESULTS}>
      <Table caption={caption} stacks>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Compare</span>
            </th>
            <th scope="col">Student</th>
            <th scope="col">Proof of each requirement</th>
            <th scope="col">Confidence</th>
            <th scope="col">Best proof</th>
            <th scope="col">
              <span className="sr-only">Shortlist</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { studentId, name, position, role, core, marks, confidence, proof, isWaiting } = row;
            return (
              <tr key={studentId} data-student={studentId}>
                <td className="w-8 max-sm:absolute max-sm:top-0 max-sm:right-0 max-sm:w-auto max-sm:p-0!">
                  <input
                    type="checkbox"
                    className="mt-1 ml-2 size-4 accent-accent max-sm:m-2 max-sm:size-6"
                    aria-label={`Compare ${name}`}
                    checked={ticked.includes(studentId)}
                    disabled={ticked.length >= MAX_COMPARED && !ticked.includes(studentId)}
                    onChange={() => onTick(studentId)}
                  />
                </td>
                <th scope="row" className="max-sm:pr-12!">
                  <div className="flex items-start">
                    <span className="min-w-8 flex-none text-soft tabular-nums empty:hidden">{position}</span>
                    <span>
                      <button type="button" className={OPEN} data-open onClick={() => onOpen(studentId)}>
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
                  {isWaiting ? <span className="text-soft">Not read yet</span> : confidence && <ConfidenceChip level={confidence} />}
                </td>
                <td className="w-[34%] max-w-0 truncate text-soft max-sm:w-auto max-sm:max-w-none max-sm:whitespace-normal">
                  {proof && `"${proof}"`}
                </td>
                <td className={ADD}>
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
    <div className={RESULTS}>
      <Table caption="Not eligible">
        <thead>
          <tr>
            <th scope="col">Student</th>
            <th scope="col">This job asks for</th>
            <th scope="col">
              <span className="sr-only">Shortlist</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.studentId} data-student={row.studentId}>
              <th scope="row">
                <button type="button" className={OPEN} data-open onClick={() => onOpen(row.studentId)}>
                  {row.name}
                </button>
                <span className="block text-small font-normal text-soft">{factsOf(row)}</span>
              </th>
              <td>{row.failed.join(" and ")}</td>
              <td className={ADD}>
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
