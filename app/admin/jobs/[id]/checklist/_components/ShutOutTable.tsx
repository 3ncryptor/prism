import { Table } from "@/components/ui/Table";
import type { Rule, RuleType } from "@/lib/schemas/checklist";
import type { ChecklistPreview } from "@/lib/services/checklistService";

const NAMES: Record<RuleType, string> = { MIN_CGPA: "CGPA", BRANCH: "branch", BATCH: "graduating year", MIN_EXPERIENCE_MONTHS: "experience" };

/** Which rule shuts out how many, so the officer sees what a softer rule would change. */
export function ShutOutTable({ preview, rules }: { preview: ChecklistPreview; rules: Rule[] }) {
  const blocking = rules.filter((rule) => rule.blocking).length;

  return (
    <Table caption="Students shut out, by rule">
      <thead>
        <tr>
          <th scope="col">Shut out</th>
          <th scope="col" data-number>
            Students
          </th>
        </tr>
      </thead>
      <tbody>
        {preview.rules
          .filter(({ only }) => only > 0)
          .map(({ rule, only }) => (
            <tr key={rule}>
              <th scope="row">Only {NAMES[rule]} stops</th>
              <td data-number>{only}</td>
            </tr>
          ))}
        {preview.several > 0 && (
          <tr>
            <th scope="row">{blocking === 2 ? "Both stop" : "More than one stops"}</th>
            <td data-number>{preview.several}</td>
          </tr>
        )}
      </tbody>
    </Table>
  );
}
