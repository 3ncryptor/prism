"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toQuery } from "@/app/admin/students/_components/query";
import { DotField } from "@/components/shared/DotField";
import { cn } from "@/lib/cn";
import { PLACEMENT_NAMES } from "@/lib/results/words";
import { PLACEMENT_STATUSES, type PlacementStatus } from "@/lib/schemas/placement";
import type { StudentFilter, StudentView } from "@/lib/schemas/studentList";

const COLOR: Record<PlacementStatus, string> = { PLACED: "var(--data-1)", IN_PROCESS: "var(--data-3)", NOT_PLACED: "var(--data-none)" };

interface StudentDotsProps {
  filter: StudentFilter;
  counts: Record<StudentView, number>;
}

/** One dot per student, by placement. A group opens its students, and a second press shows everyone again. */
export function StudentDots({ filter, counts }: StudentDotsProps) {
  const router = useRouter();
  const current = PLACEMENT_STATUSES.find((status) => status === filter.view);
  const addressOf = (status: PlacementStatus) => {
    const query = toQuery({ ...filter, view: status === current ? "ALL" : status });
    return `/admin/students${query && `?${query}`}`;
  };
  return (
    <DotField
      current={current}
      onPick={(status) => router.replace(addressOf(status as PlacementStatus), { scroll: false })}
      groups={PLACEMENT_STATUSES.map((status) => ({
        key: status,
        size: counts[status],
        color: COLOR[status],
        label: (
          <Link
            href={addressOf(status)}
            replace
            scroll={false}
            aria-current={status === current || undefined}
            className={cn("block text-small text-soft hover:text-ink", status === current && "text-ink")}
          >
            <b className="block text-body font-semibold text-ink tabular-nums">{counts[status]}</b>
            {PLACEMENT_NAMES[status]}
          </Link>
        ),
      }))}
    />
  );
}
