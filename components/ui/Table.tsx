import type { ReactNode } from "react";
import styles from "./Table.module.css";

interface TableProps {
  /** Said by screen readers before the table. Not drawn, because a heading usually sits above it. */
  caption: string;
  /** Turns rows into short records on a phone. Leave it off for tables that must stay a grid. */
  stacks?: boolean;
  children: ReactNode;
}

/** Give each row a `<th scope="row">`, and cells that hold numbers `data-number`. */
export function Table({ caption, stacks = false, children }: TableProps) {
  return (
    <div className={styles.scroll}>
      <table className={stacks ? `${styles.table} ${styles.stacks}` : styles.table}>
        <caption className="visually-hidden">{caption}</caption>
        {children}
      </table>
    </div>
  );
}
