"use client";

import { useEffect, useState } from "react";
import { DotField, type DotGroup } from "@/components/shared/DotField";
import { GROUP_COLORS } from "@/components/shared/groupColors";
import { GROUP_NAMES } from "@/lib/results/words";

/** Made-up numbers, for people who have no job of their own to look at yet. */
const SIZES = [
  ["STRONG", 12],
  ["GOOD", 24],
  ["PARTIAL", 61],
  ["FEW", 286],
  ["NEEDS_LOOK", 38],
  ["NOT_ELIGIBLE", 79],
] as const;
const TOTAL = SIZES.reduce((sum, [, size]) => sum + size, 0);
const WAIT_MS = 700;

const label = (name: string, size: number) => (
  <span className="flex flex-col whitespace-nowrap text-small text-soft">
    <b className="text-medium font-semibold text-ink tabular-nums">{size}</b>
    {name}
  </span>
);
const SORTED: DotGroup[] = SIZES.map(([group, size]) => ({ key: group, size, color: GROUP_COLORS[group], label: label(GROUP_NAMES[group], size) }));
const EVERYONE: DotGroup[] = [{ key: "STRONG", size: TOTAL, color: "var(--data-3)", label: label("Everyone", TOTAL) }];

/** All students as dots, which then travel to the group that Prism puts them in. */
export function MatchedStudents() {
  const [isSorted, setIsSorted] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSorted(true), WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  return <DotField groups={isSorted ? SORTED : EVERYONE} />;
}
