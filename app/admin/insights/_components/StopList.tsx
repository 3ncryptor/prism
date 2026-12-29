import Link from "next/link";
import { IS_OURS, STOP_WORDS } from "@/app/admin/insights/_components/stopWords";
import type { Stop } from "@/lib/insights/leftBehind";

interface StopListProps {
  stops: { stop: Stop; count: number; href: string }[];
  current: Stop;
}

/** What stopped students, as a list of things to do. Darker bars are for the placement team itself. */
export function StopList({ stops, current }: StopListProps) {
  const most = Math.max(...stops.map(({ count }) => count));
  return (
    <ul className="mt-4">
      {stops.map(({ stop, count, href }) => (
        <li key={stop} className="border-b border-line">
          <Link
            href={href}
            scroll={false}
            aria-current={stop === current ? "true" : undefined}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-md px-2 py-2 text-ink hover:bg-hover hover:no-underline aria-[current]:bg-selected sm:grid-cols-[16rem_minmax(0,1fr)_3rem_14rem]"
          >
            <span>{STOP_WORDS[stop].name}</span>
            <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-press max-sm:order-last max-sm:col-span-2">
              <span
                className={`block h-full rounded-full ${IS_OURS.has(stop) ? "bg-data-1" : "bg-data-3"}`}
                style={{ width: `${(100 * count) / most}%` }}
              />
            </span>
            <b className="text-right font-semibold tabular-nums">{count}</b>
            <span className="text-soft max-sm:col-span-2">{STOP_WORDS[stop].who}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
