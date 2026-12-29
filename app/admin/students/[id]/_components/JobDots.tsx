import type { StudentDetail } from "@/lib/services/studentDetailService";

/** One dot is one job this student was matched with. */
export function JobDots({ summary }: Pick<StudentDetail, "summary">) {
  const parts = [
    { label: "Good match", count: summary.good, color: "bg-data-1" },
    { label: "Close, one core requirement short", count: summary.close, color: "bg-data-2" },
    { label: "Too few matches", count: summary.tooLow, color: "bg-data-4" },
    { label: "Needs a look", count: summary.needsLook, color: "bg-data-wait" },
    { label: "Stopped by a rule", count: summary.blocked.total, color: "bg-data-none" },
  ].filter(({ count }) => count > 0);

  return (
    <ul className="mt-4 flex flex-wrap gap-x-9 gap-y-4">
      {parts.map(({ label, count, color }) => (
        <li key={label}>
          <span aria-hidden="true" className="flex max-w-60 flex-wrap gap-1">
            {Array.from({ length: count }, (_, index) => (
              <i key={index} className={`size-3 rounded-full ${color}`} />
            ))}
          </span>
          <span className="mt-1.5 block text-small">
            <b className="font-semibold tabular-nums">{count}</b> <span className="text-soft">{label}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
