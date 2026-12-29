import type { ReactNode } from "react";
import Link from "next/link";
import type { TodayKpis } from "@/lib/today/kpis";

/** The four numbers, as buildPlan.md section 8.3 defines them. A number without anything to measure says so. */
export function KpiRow({ kpis: { placed, neverShortlisted, daysToShortlist, offersPer10Sent } }: { kpis: TodayKpis }) {
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-6 frame:grid-cols-4">
      <Kpi label="Placed" href="/admin/students?view=PLACED" change={since(placed.value, placed.previous)}>
        {placed.value} <Of>of {placed.of}</Of>
      </Kpi>
      <Kpi
        label="Never shortlisted"
        href="/admin/students?view=NOT_SHORTLISTED"
        change={neverShortlisted && since(neverShortlisted.value, neverShortlisted.previous)}
      >
        {neverShortlisted && (
          <>
            {neverShortlisted.value} <Of>{neverShortlisted.eligible} could apply</Of>
          </>
        )}
      </Kpi>
      <Kpi label="Days from JD to list" change={daysToShortlist && since(daysToShortlist.value, daysToShortlist.previous)}>
        {daysToShortlist?.value}
      </Kpi>
      <Kpi label="Offers per 10 sent" change={offersPer10Sent && since(offersPer10Sent.value, offersPer10Sent.previous)}>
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

function Kpi({ label, href, change, children }: { label: string; href?: string; change: string | null; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-soft">{href ? <Link href={href}>{label}</Link> : label}</dt>
      <dd>
        <span className="block text-figure leading-10 font-semibold tracking-tight tabular-nums">{children || <Of>Nothing to measure yet</Of>}</span>
        {change && <span className="text-small text-soft">{change}</span>}
      </dd>
    </div>
  );
}
