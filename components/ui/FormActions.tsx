import type { ReactNode } from "react";

/** The buttons under a form or a section, in one row that wraps. */
export function FormActions({ children }: { children: ReactNode }) {
  return <div className="mt-4 flex flex-wrap items-center gap-4">{children}</div>;
}
