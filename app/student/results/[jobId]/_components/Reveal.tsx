"use client";

import { useEffect, useState, type ReactNode } from "react";
import { DotField, type DotGroup } from "@/components/shared/DotField";
import { cn } from "@/lib/cn";

const WAIT_MS = 350;

interface RevealProps {
  /** Students on the list, for someone who is one of them. Null for everyone else, who is told at once. */
  listed: number | null;
  /** The answer in words. It is in the page from the start, for screen readers and without scripts. */
  children: ReactNode;
}

/** One dot for each student on the list. The student's own dot steps out first, and then the words appear. */
export function Reveal({ listed, children }: RevealProps) {
  const [isTold, setIsTold] = useState(listed === null);
  useEffect(() => {
    const timer = setTimeout(() => setIsTold(true), WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  if (listed === null) return <div className="mt-6">{children}</div>;
  const others = listed - 1;
  const groups: DotGroup[] = [
    { key: "you", size: isTold ? 1 : 0, color: "var(--accent)", label: isTold ? "You" : "" },
    { key: "others", size: isTold ? others : listed, color: "var(--data-3)", label: others > 0 ? "On the list with you" : "" },
  ];

  return (
    <>
      <div className="mt-6">
        <DotField groups={groups} isSmall />
      </div>
      <div
        className={cn(
          "mt-6 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none",
          !isTold && "translate-y-2 opacity-0",
        )}
      >
        {children}
      </div>
    </>
  );
}
