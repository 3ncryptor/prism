import { PeopleButton, type PeopleOf } from "@/app/admin/insights/_components/PeoplePanel";

export interface Column {
  key: string;
  /** Under the column. */
  label: string;
  count: number;
  /** The part drawn darker, from the bottom. All of it, if left out. */
  marked?: number;
  /** Shown while the pointer or the keyboard is on the column. */
  tip: string;
  people: PeopleOf;
}

/** How many are in each range. Each column carries its number, so it needs no scale. */
export function Columns({ columns, axis }: { columns: Column[]; axis: string }) {
  const most = Math.max(1, ...columns.map(({ count }) => count));
  const height = (count: number) => `${(100 * count) / most}%`;
  return (
    <>
      <ul className="mt-4 flex gap-1">
        {columns.map(({ key, label, count, marked = count, tip, people }) => (
          <li key={key} className="group/column relative flex min-w-0 flex-1 flex-col">
            <PeopleButton of={people} aria-label={tip} className="flex h-40 flex-col justify-end">
              <span aria-hidden="true" className="text-center text-small tabular-nums">
                {count}
              </span>
              <span aria-hidden="true" className="flex min-h-0 flex-col gap-px" style={{ height: height(count) }}>
                {count > marked && <span className="min-h-1 rounded-sm bg-data-none" style={{ flexGrow: count - marked }} />}
                {marked > 0 && (
                  <span
                    className="min-h-1 rounded-sm bg-data-2 transition-opacity duration-150 group-hover/column:opacity-80"
                    style={{ flexGrow: marked }}
                  />
                )}
              </span>
            </PeopleButton>
            <span aria-hidden="true" className="mt-1 border-t border-line pt-1 text-center text-small text-soft tabular-nums">
              {label}
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md bg-float px-2 py-1 text-small whitespace-nowrap shadow-float group-focus-within/column:block group-hover/column:block"
            >
              {tip}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-center text-small text-soft">{axis}</p>
    </>
  );
}
