import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { DotField } from "@/components/shared/DotField";
import { LOSS_NAMES } from "@/app/admin/jobs/[id]/why/_components/whyWords";
import type { WhyView } from "@/lib/services/whyService";

/** Everyone, in exactly one line. Each line opens its students. */
export function LossList({ why: { losses, rules, names, total } }: { why: WhyView }) {
  const { good, byRule, noResume, notMatched, severalRules, needsLook, tooLow } = losses;
  const wordsOf = (type: string) => rules.find((rule) => rule.type === type)?.words ?? "a rule";
  const shutOut = [...byRule.map(({ rule, students }) => ({ key: rule as string, name: `Shut out only by ${wordsOf(rule)}`, students }))];
  const lines = [
    { key: "good", name: "Good or strong match", students: good, color: "var(--data-1)" },
    { key: "needsLook", name: LOSS_NAMES.needsLook, students: needsLook, color: "var(--data-wait)" },
    { key: "tooLow", name: LOSS_NAMES.tooLow, students: tooLow, color: "var(--data-3)" },
    ...[
      ...shutOut,
      { key: "severalRules", name: LOSS_NAMES.severalRules, students: severalRules },
      { key: "noResume", name: LOSS_NAMES.noResume, students: noResume },
      { key: "notMatched", name: LOSS_NAMES.notMatched, students: notMatched },
    ]
      .sort((a, b) => b.students.length - a.students.length)
      .map((line) => ({ ...line, color: "var(--data-none)" })),
  ].filter(({ students }) => students.length > 0);
  const groups = [
    { key: "good", size: good.length, color: "var(--data-1)", label: "Good" },
    { key: "look", size: needsLook.length, color: "var(--data-wait)", label: "Need a look" },
    { key: "low", size: tooLow.length, color: "var(--data-3)", label: "Too little shown" },
    { key: "out", size: total - good.length - needsLook.length - tooLow.length, color: "var(--data-none)", label: "Never compared" },
  ].filter(({ size }) => size > 0);

  return (
    <>
      <div className="mt-5 max-sm:hidden" aria-hidden="true">
        <DotField
          groups={groups.map((group) => ({
            ...group,
            label: (
              <span className="flex items-baseline gap-1.5">
                <b className="text-medium font-semibold tabular-nums">{group.size}</b>
                <span className="text-small text-soft">{group.label}</span>
              </span>
            ),
          }))}
        />
      </div>
      <ul aria-label="Where the students are" className="mt-5 border-t border-line">
        {lines.map(({ key, name, students, color }) => (
          <li key={key} className="border-b border-line">
            <details className="group">
              <summary className="grid cursor-pointer list-none grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 py-2.5 hover:bg-hover max-sm:min-h-11">
                <ChevronRight aria-hidden="true" className="size-4 text-soft transition-transform duration-150 group-open:rotate-90" />
                <span>{name}</span>
                <b className="font-semibold tabular-nums">{students.length}</b>
                <span aria-hidden="true" className="col-span-2 col-start-2 h-1.5 overflow-hidden rounded-full bg-sunk">
                  <span className="block h-full rounded-full" style={{ width: `${(100 * students.length) / total}%`, background: color }} />
                </span>
              </summary>
              <ul className="grid gap-x-6 gap-y-1 pt-1 pb-3 pl-6.5 sm:grid-cols-2 lg:grid-cols-3">
                {students.map((id) => (
                  <li key={id} className="wrap-anywhere">
                    <Link href={`/admin/students/${id}`}>{names[id] ?? "Student who left"}</Link>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
