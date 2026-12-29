import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface SortHeadingProps {
  /** Undefined when the table is sorted by something else. */
  direction?: "ascending" | "descending";
  onSort: () => void;
  isNumber?: boolean;
  children: ReactNode;
}

/** A column heading that sorts the table. On a phone the headings are hidden, so nobody should tab into them. A second press turns the order around. */
export function SortHeading({ direction, onSort, isNumber, children }: SortHeadingProps) {
  return (
    <th scope="col" aria-sort={direction} data-number={isNumber || undefined}>
      <button type="button" onClick={onSort} className={cn("max-sm:hidden", direction && "font-semibold text-ink")}>
        {children}
        {direction && <span aria-hidden="true"> {direction === "ascending" ? "↑" : "↓"}</span>}
      </button>
    </th>
  );
}
