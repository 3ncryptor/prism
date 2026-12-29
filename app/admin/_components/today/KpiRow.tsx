import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import type { Goals } from "@/lib/schemas/goals";
import { progressTo, type GoalProgress } from "@/lib/today/goals";
import type { TodayKpis } from "@/lib/today/kpis";

interface KpiRowProps {
  kpis: TodayKpis;
  goals: Goals;
  /** What each number is compared with. Without it: the start of the month. */
  notes?: Partial<Record<Exclude<keyof Goals, "neverShortlisted">, string>>;
}

/** The four numbers, as buildPlan.md section 8.3 defines them. A number without anything to measure says so. */
export function KpiRow({ kpis, goals, notes }: KpiRowProps) {
  const { placed, neverShortlisted, daysToShortlist, offersPer10Sent } = kpis;
  return (
    <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-8 frame:grid-cols-4">
      <Kpi
        label="Placed"
        link={{ href: "/admin/students?view=NOT_PLACED", words: "See who is left" }}
        progress={progressTo(kpis, goals, "placed")}
        goal={(goal) => `Goal ${goal}%`}
        change={notes ? notes.placed : since(placed.value, placed.previous)}
      >
        {placed.value} <Of>of {placed.of}</Of>
      </Kpi>
      <Kpi
        label="Never shortlisted"
        link={{ href: "/admin/insights/left-behind", words: "See what stopped them" }}
        progress={progressTo(kpis, goals, "neverShortlisted")}
        goal={(goal) => `Goal ${goal} or fewer`}
        change={
          neverShortlisted &&
          [`${neverShortlisted.eligible} could apply`, !notes && since(neverShortlisted.value, neverShortlisted.previous)].filter(Boolean).join(", ")
        }
      >
        {neverShortlisted?.value}
      </Kpi>
      <Kpi
        label="Days from JD to list"
        link={{ href: "/admin/companies", words: "See it per company" }}
        progress={progressTo(kpis, goals, "daysToShortlist")}
        goal={(goal) => `Goal ${goal} or fewer`}
        change={notes ? notes.daysToShortlist : daysToShortlist && since(daysToShortlist.value, daysToShortlist.previous)}
      >
        {daysToShortlist?.value}
      </Kpi>
      <Kpi
        label="Offers per 10 sent"
        link={{ href: "/admin/insights/outcomes", words: "See outcomes" }}
        progress={progressTo(kpis, goals, "offersPer10Sent")}
        goal={(goal) => `Goal ${goal}`}
        change={notes ? notes.offersPer10Sent : offersPer10Sent && since(offersPer10Sent.value, offersPer10Sent.previous)}
      >
        {offersPer10Sent?.value}
      </Kpi>
    </dl>
  );
}

const Of = ({ children }: { children: ReactNode }) => <span className="text-body font-normal tracking-normal text-soft">{children}</span>;

function since(value: number, previous: number | null): string {
  if (previous === null) return "New this month";
  const change = Math.round((value - previous) * 10) / 10;
  return change === 0 ? "Same as at the start of the month" : `${Math.abs(change)} ${change > 0 ? "more" : "fewer"} than at the start of the month`;
}

interface KpiProps {
  label: string;
  /** Where the people or jobs behind the number are. */
  link: { href: string; words: string };
  /** Null without a goal. */
  progress: GoalProgress | null;
  goal: (goal: number) => string;
  change: string | null | undefined;
  children: ReactNode;
}

function Kpi({ label, link, progress, goal, change, children }: KpiProps) {
  return (
    <div className="flex flex-col">
      <dt className="text-soft">{label}</dt>
      <dd className="flex flex-1 flex-col items-start">
        <span className="block h-10 text-figure leading-10 font-semibold tracking-tight tabular-nums">
          {children ?? <Of>Nothing to measure yet</Of>}
        </span>
        {progress && (
          <>
            <span aria-hidden="true" className="mt-2 block h-2 w-full overflow-hidden rounded-full bg-press">
              <span
                className={cn("block h-full rounded-full", progress.isMet ? "bg-good" : "bg-data-2")}
                style={{ width: `${progress.part * 100}%` }}
              />
            </span>
            <span className="mt-2 text-small">
              {goal(progress.goal)}
              {progress.isMet && <span className="font-medium text-good">, met</span>}
            </span>
          </>
        )}
        {change && <span className="text-small text-soft">{change}</span>}
        <Link href={link.href} className="mt-1 text-small">
          {link.words}
        </Link>
      </dd>
    </div>
  );
}
