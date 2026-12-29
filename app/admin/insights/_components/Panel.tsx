import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface PanelProps {
  /** What the chart shows, as a sentence. */
  title: string;
  note?: ReactNode;
  isWide?: boolean;
  children: ReactNode;
}

/** One chart with its answer above it. Thin lines divide the panels, not boxes. */
export function Panel({ title, note, isWide = false, children }: PanelProps) {
  return (
    <section className={cn("@container min-w-0 border-t border-line pt-6", isWide && "lg:col-span-2")}>
      <h2>{title}</h2>
      {note && <p className="mt-1 text-soft">{note}</p>}
      {children}
    </section>
  );
}
