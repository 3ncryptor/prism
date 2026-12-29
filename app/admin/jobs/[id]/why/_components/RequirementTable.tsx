import type { RequirementCount } from "@/lib/results/losses";
import { ProofSquare } from "@/components/shared/ProofSquares";
import { Table } from "@/components/ui/Table";

type Answers = RequirementCount["answers"];

const COLUMNS = [
  { name: "Used", answer: "USED", color: "var(--data-2)", count: (a: Answers) => a.RESULT + a.USED },
  { name: "Something close", answer: "RELATED", color: "var(--data-3)", count: (a: Answers) => a.RELATED },
  { name: "Only listed", answer: "LISTED", color: "var(--data-wait)", count: (a: Answers) => a.LISTED + a.UNCLEAR },
  { name: "Not shown", answer: "NOT_SHOWN", color: "var(--data-none)", count: (a: Answers) => a.NOT_SHOWN + a.NOT_CHECKED },
] as const;

/** The bar and its numbers in one row, so the chart is its own table. */
export function RequirementTable({ requirements }: { requirements: RequirementCount[] }) {
  return (
    <Table caption="What the resumes show" stacks>
      <thead>
        <tr>
          <th scope="col">Requirement</th>
          <th scope="col">
            <span className="visually-hidden">Shares</span>
          </th>
          {COLUMNS.map(({ name, answer }) => (
            <th key={name} scope="col" data-number>
              <span className="inline-flex items-center gap-1.5">
                <ProofSquare answer={answer} className="size-3" />
                {name}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {requirements.map(({ itemId, text, level, answers }) => (
          <tr key={itemId}>
            <th scope="row" className="wrap-anywhere sm:max-w-72">
              {text}
              {level === "CORE" && <span className="block text-small font-normal text-soft">Core</span>}
            </th>
            <td aria-hidden="true" className="w-1/4 max-sm:hidden!">
              <span className="flex h-2 gap-0.5 overflow-hidden rounded-full">
                {COLUMNS.map(({ name, color, count }) => (
                  <span key={name} style={{ flexGrow: count(answers), background: color }} />
                ))}
              </span>
            </td>
            {COLUMNS.map(({ name, count }) => (
              <td key={name} data-label={name} data-number>
                {count(answers)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
