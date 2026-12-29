"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { resultsUrl } from "@/app/admin/jobs/[id]/results/_components/resultsUrl";
import { DotField } from "@/components/shared/DotField";
import { GROUP_NAMES } from "@/lib/results/words";
import { GROUPS, type Group } from "@/lib/schemas/run";

export const GROUP_COLORS: Record<Group, string> = {
  STRONG: "var(--data-1)",
  GOOD: "var(--data-2)",
  PARTIAL: "var(--data-3)",
  FEW: "var(--data-4)",
  NEEDS_LOOK: "var(--data-wait)",
  NOT_ELIGIBLE: "var(--data-none)",
};

interface GroupFilterProps {
  jobId: string;
  group: Group;
  counts: Partial<Record<Group, number>>;
}

/** Every group with its size, above one dot per student. A click on either opens the group. */
export function GroupFilter({ jobId, group: current, counts }: GroupFilterProps) {
  const router = useRouter();
  const groups = GROUPS.map((group) => ({
    key: group,
    size: counts[group] ?? 0,
    color: GROUP_COLORS[group],
    label: (
      <Link
        href={resultsUrl(jobId, group)}
        aria-current={group === current ? "true" : undefined}
        scroll={false}
        className="-ml-1 flex flex-col-reverse rounded-md px-1 text-small leading-4 text-soft @min-[600px]:max-w-20 @min-[760px]:max-w-none @min-[760px]:whitespace-nowrap hover:text-ink hover:no-underline aria-[current]:font-semibold aria-[current]:text-ink"
      >
        <span className="flex items-baseline gap-1.5">
          <i aria-hidden="true" className="size-2 flex-none rounded-full" style={{ background: GROUP_COLORS[group] }} />
          {GROUP_NAMES[group]}
        </span>{" "}
        <b className="text-[1.125rem] leading-6 font-semibold tracking-tight text-ink tabular-nums">{counts[group] ?? 0}</b>
      </Link>
    ),
  }));

  return (
    <nav aria-label="Groups" className="mt-5">
      <DotField groups={groups} current={current} onPick={(group) => router.push(resultsUrl(jobId, group as Group), { scroll: false })} />
    </nav>
  );
}
