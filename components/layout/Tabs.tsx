import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";

interface TabsProps {
  /** Said by screen readers, such as "Settings". */
  label: string;
  tabs: { href: string; label: ReactNode }[];
  /** The address of the open tab. */
  current: string;
  className?: string;
}

/** Pages that belong together, under one title. */
export function Tabs({ label, tabs, current, className }: TabsProps) {
  return (
    <nav aria-label={label} className={cn("mt-6 flex w-fit max-w-full flex-wrap gap-1 rounded-lg bg-sunk p-1", className)}>
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === current ? "page" : undefined}
          className="flex min-h-[calc(var(--control)-8px)] items-center rounded-md px-4 text-soft transition-colors duration-150 hover:text-ink hover:no-underline aria-[current]:bg-float aria-[current]:font-medium aria-[current]:text-ink aria-[current]:shadow-low"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
