import { PeopleButton, type PeopleOf } from "@/app/admin/insights/_components/PeoplePanel";
import type { Per10 } from "@/lib/insights/kpis";

interface RateRow extends Per10 {
  key: string;
  name: string;
  color: string;
  people: PeopleOf;
}

const SCALE = [0, 2, 4, 6, 8, 10];

/** A rate with the range it most likely lies in, on one scale from 0 to 10. */
export function RateRows({ rows }: { rows: RateRow[] }) {
  return (
    <div className="mt-4">
      <ul>
        {rows.map(({ key, name, color, sent, offers, per10, range, people }) => (
          <li key={key} className="border-b border-line">
            <PeopleButton
              of={people}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2 @min-[600px]:grid-cols-[8rem_10rem_minmax(0,1fr)_3rem]"
            >
              <span>{name}</span>
              <span className="text-soft tabular-nums">
                {offers} {offers === 1 ? "offer" : "offers"} from {sent}
              </span>
              <span aria-hidden="true" className="relative h-6 @max-[600px]:order-last @max-[600px]:col-span-2">
                <span className="absolute inset-x-0 top-1/2 border-t border-line" />
                {range && (
                  <span
                    className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full opacity-40"
                    style={{ left: `${range.low * 10}%`, width: `${(range.high - range.low) * 10}%`, background: color }}
                  />
                )}
                {per10 !== null && (
                  <span
                    className="absolute top-1/2 size-3 -translate-1/2 rounded-full ring-2 ring-panel"
                    style={{ left: `${per10 * 10}%`, background: color }}
                  />
                )}
              </span>
              <span className="text-right font-semibold tabular-nums @max-[600px]:col-start-2 @max-[600px]:row-start-2 @max-[600px]:hidden">
                {per10 === null ? "" : per10.toFixed(1)}
              </span>
            </PeopleButton>
          </li>
        ))}
      </ul>
      <div
        aria-hidden="true"
        className="relative mt-1 hidden h-4 text-small text-soft tabular-nums @min-[600px]:ml-[calc(18rem+2rem)] @min-[600px]:mr-16 @min-[600px]:block"
      >
        {SCALE.map((mark) => (
          <span key={mark} className="absolute -translate-x-1/2" style={{ left: `${mark * 10}%` }}>
            {mark}
          </span>
        ))}
      </div>
    </div>
  );
}
