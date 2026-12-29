import type { ReactNode } from "react";

/** One rule. Its parts sit closer together than the fields of a form. */
export function RuleRow({ children }: { children: ReactNode }) {
  return <div className="grid gap-2 border-b border-line py-4 *:mt-0">{children}</div>;
}
