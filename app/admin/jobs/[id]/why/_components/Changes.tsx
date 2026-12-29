import Link from "next/link";
import { Table } from "@/components/ui/Table";
import { FACT_NAMES } from "@/lib/results/words";
import { resultsUrl } from "@/app/admin/jobs/[id]/results/_components/resultsUrl";
import type { RuleType } from "@/lib/schemas/checklist";
import type { WhyView } from "@/lib/services/whyService";

const signed = (count: number) => (count > 0 ? `+${count}` : count < 0 ? `−${-count}` : "0");
const range = (low: number, high: number) => (low === high ? signed(low) : `${signed(low)} to ${signed(high)}`);

function ruleChange(rule: RuleType, value: number | string): string {
  if (rule === "MIN_CGPA") return `Lower the CGPA to ${value}`;
  if (rule === "MIN_EXPERIENCE_MONTHS") return `Ask for ${value} months of experience`;
  return `${FACT_NAMES[rule]}: allow ${value} too`;
}

/** Each change on its own, counted for this job. Nothing here is saved. */
export function Changes({ jobId, why: { changes, toSettle, requirements } }: { jobId: string; why: WhyView }) {
  const textOf = new Map(requirements.map(({ itemId, text }) => [itemId, text]));
  const items = (changes?.items ?? []).filter(({ good }) => good !== 0);
  const criteria = `/admin/jobs/${jobId}/checklist`;
  const rows = [
    ...(toSettle.length > 0
      ? [
          {
            key: "settle",
            words: `Settle the ${toSettle.length} in Needs a look`,
            eligible: "0",
            good: range(0, toSettle.length),
            href: resultsUrl(jobId, "NEEDS_LOOK"),
            go: "Look now",
          },
        ]
      : []),
    ...(changes?.rules ?? []).map(({ rule, value, eligible, goodLow, goodHigh }) => ({
      key: `${rule} ${value}`,
      words: ruleChange(rule as RuleType, value),
      eligible: signed(eligible),
      good: goodLow === goodHigh ? signed(goodLow) : `about ${range(goodLow, goodHigh)}`,
      href: criteria,
      go: "Criteria",
    })),
    ...items.map(({ itemId, to, good, isExact }) => ({
      key: itemId,
      words: `${textOf.get(itemId) ?? "One requirement"}: ${to === "NICE" ? "good to have" : "must have"}`,
      eligible: "0",
      good: `${isExact ? "" : "about "}${signed(good)}`,
      href: criteria,
      go: "Criteria",
    })),
  ];

  return (
    <>
      {!changes && <p className="mt-2">The changes could not be worked out right now. Everything else on this page is complete.</p>}
      {changes && rows.length === 0 && <p className="mt-2">No single change of the criteria would add a good match.</p>}
      {rows.length > 0 && (
        <>
          <Table caption="What would change it" stacks>
            <thead>
              <tr>
                <th scope="col">Change</th>
                <th scope="col" data-number>
                  Can apply
                </th>
                <th scope="col" data-number>
                  Good matches
                </th>
                <th scope="col">
                  <span className="visually-hidden">Where to do it</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, words, eligible, good, href, go }) => (
                <tr key={key}>
                  <th scope="row">{words}</th>
                  <td data-label="Can apply" data-number>
                    {eligible}
                  </td>
                  <td data-label="Good matches" data-number>
                    {good}
                  </td>
                  <td className="text-right max-sm:text-left">
                    <Link href={href} aria-label={`${go}, for: ${words}`}>
                      {go}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          {(changes?.rules.length ?? 0) > 0 && (
            <p className="mt-2 text-small text-soft">&quot;About&quot; is a range, because nobody has read those resumes for this job yet.</p>
          )}
        </>
      )}
    </>
  );
}
