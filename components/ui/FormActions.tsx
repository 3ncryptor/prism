import type { ReactNode } from "react";
import styles from "./FormActions.module.css";

/** The buttons under a form or a section, in one row that wraps. */
export function FormActions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>;
}
