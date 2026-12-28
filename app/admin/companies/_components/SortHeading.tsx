import type { ReactNode } from "react";
import styles from "./SortHeading.module.css";

interface SortHeadingProps {
  /** Undefined when the table is sorted by something else. */
  direction?: "ascending" | "descending";
  onSort: () => void;
  isNumber?: boolean;
  children: ReactNode;
}

/** A column heading that sorts the table. A second press turns the order around. */
export function SortHeading({ direction, onSort, isNumber, children }: SortHeadingProps) {
  return (
    <th scope="col" aria-sort={direction} data-number={isNumber || undefined}>
      <button type="button" onClick={onSort} className={styles.sort}>
        {children}
        {direction && <span aria-hidden="true"> {direction === "ascending" ? "↑" : "↓"}</span>}
      </button>
    </th>
  );
}
