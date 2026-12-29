import { REASON_NAMES } from "@/lib/results/words";
import type { StopCount } from "@/lib/services/companyFigures";

/** Why this company did not take students who were sent, the most frequent reason first. */
export function CompanyStops({ stops }: { stops: StopCount[] }) {
  const most = Math.max(...stops.map(({ students }) => students));
  return (
    <section>
      <h2>Where our students stop</h2>
      <ul className="mt-4 grid gap-2">
        {stops.map(({ reason, students }) => (
          <li key={reason} className="grid grid-cols-[minmax(0,12rem)_1fr_2rem] items-center gap-2">
            <span>{REASON_NAMES[reason]}</span>
            <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-press">
              <span className="block h-full rounded-full bg-data-2" style={{ width: `${(100 * students) / most}%` }} />
            </span>
            <span className="text-right tabular-nums">{students}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
