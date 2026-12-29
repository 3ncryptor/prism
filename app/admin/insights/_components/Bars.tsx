import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { PeopleButton, type PeopleOf } from "@/app/admin/insights/_components/PeoplePanel";

export interface Bar {
  key: string;
  label: ReactNode;
  /** From 0 to 1. */
  part: number;
  /** The number in words, such as "12 of 40". */
  value: string;
  people: PeopleOf;
  color?: string;
}

interface BarsProps {
  bars: Bar[];
  /** For long names beside short numbers. */
  hasLongNames?: boolean;
}

/** One line for each thing. Its name and its number stand beside the bar, and the line opens its students. */
export function Bars({ bars, hasLongNames = false }: BarsProps) {
  return (
    <ul className="mt-4 grid gap-1">
      {bars.map(({ key, label, part, value, people, color = "var(--data-2)" }) => (
        <li key={key}>
          <PeopleButton
            of={people}
            className={cn(
              "group/bar grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-md py-1 max-frame:min-h-11",
              hasLongNames ? "@min-[420px]:grid-cols-[12rem_minmax(0,1fr)_2rem]" : "@min-[420px]:grid-cols-[8rem_minmax(0,1fr)_7rem]",
            )}
          >
            <span className="truncate">{label}</span>
            <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-sunk @max-[420px]:order-last @max-[420px]:col-span-2">
              <span
                className="block h-full rounded-full transition-opacity duration-150 group-hover/bar:opacity-80"
                style={{ width: `${Math.max(part > 0 ? 1 : 0, 100 * part)}%`, background: color }}
              />
            </span>
            <span className="text-right text-soft tabular-nums">{value}</span>
          </PeopleButton>
        </li>
      ))}
    </ul>
  );
}
