import type { Metadata } from "next";
import Link from "next/link";
import { Bars } from "@/app/admin/insights/_components/Bars";
import { DashboardPage } from "@/app/admin/insights/_components/DashboardPage";
import { readFilter } from "@/lib/insights/filterAddress";
import { PeopleCount } from "@/app/admin/insights/_components/PeoplePanel";
import { RateRows } from "@/app/admin/insights/_components/RateRows";
import { Table } from "@/components/ui/Table";
import { requireRole } from "@/lib/auth/guard";
import { REASON_NAMES } from "@/lib/results/words";
import { getInsights, type OutcomesView } from "@/lib/services/insightsService";

export const metadata: Metadata = { title: "Outcomes" };

const FIRST_JOBS = 8;
const GROUP_WORDS = { STRONG: "Strong", GOOD: "Good", OTHERS: "Added by you", UNKNOWN: "No result then" } as const;
const GROUP_SHADES = { STRONG: "var(--data-1)", GOOD: "var(--data-2)", OTHERS: "var(--data-3)", UNKNOWN: "var(--data-3)" } as const;

/** I4: whether the shortlists work, and whether Prism is right. Spec: buildPlan.md section 8.6. */
export default async function OutcomesPage({ searchParams }: PageProps<"/admin/insights/outcomes">) {
  await requireRole("ADMIN");
  const filter = readFilter(await searchParams);
  const view = (await getInsights("outcomes", filter)) as OutcomesView;
  const { byGroup, byCompany, withoutOffer, entries, jobs, sent } = view;
  const entryOf = new Map(entries.map((entry) => [entry.id, entry]));
  const behind = (title: string, entryIds: string[]) => ({
    title,
    entryIds,
    studentIds: [...new Set(entryIds.map((id) => entryOf.get(id)?.studentId ?? ""))],
  });
  const missingOf = Map.groupBy(withoutOffer.reasonMissing.entryIds, (id) => entryOf.get(id)?.jobId ?? "");
  const missing = jobs
    .map((job) => ({ ...job, count: missingOf.get(job.id)?.length ?? 0 }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
  const mostStopped = withoutOffer.byReason[0]?.count ?? 1;

  return (
    <DashboardPage
      path="/admin/insights/outcomes"
      title={view.summary}
      filter={filter}
      season={view.season}
      seasons={view.seasons}
      people={view.people}
    >
      {sent.count > 0 && (
        <>
          <section className="@container mt-10">
            <h2>Offers per 10 students sent, by Prism&apos;s group</h2>
            <p className="text-soft">The band is where the true number most likely is. A wide band means few students.</p>
            <RateRows
              rows={byGroup
                .filter((row) => row.sent > 0)
                .map((row) => ({
                  ...row,
                  key: row.group,
                  name: GROUP_WORDS[row.group],
                  color: GROUP_SHADES[row.group],
                  people: { ...behind(`${GROUP_WORDS[row.group]}, sent`, row.entryIds), leaveOut: ["GROUP"] },
                }))}
            />
          </section>
          <div className="mt-10 grid gap-10 lg:grid-cols-2">
            <section className="@container min-w-0">
              <h2>Why {withoutOffer.count} got no offer</h2>
              <p className="text-soft">Open a reason to see what these students have in common.</p>
              <Bars
                hasLongNames
                bars={withoutOffer.byReason.map(({ reason, count, entryIds }) => ({
                  key: reason,
                  label: REASON_NAMES[reason],
                  part: count / mostStopped,
                  value: `${count}`,
                  people: behind(REASON_NAMES[reason], entryIds),
                }))}
              />
              {withoutOffer.stillWaiting.count > 0 && (
                <p className="mt-4 text-soft">{withoutOffer.stillWaiting.count} are still waiting for the company.</p>
              )}
              {missing.length > 0 && (
                <>
                  <h3 className="mt-6">{withoutOffer.reasonMissing.count} have no reason yet</h3>
                  <ul className="mt-1">{missing.slice(0, FIRST_JOBS).map(toRow)}</ul>
                  {missing.length > FIRST_JOBS && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-accent">{missing.length - FIRST_JOBS} more jobs</summary>
                      <ul className="mt-1">{missing.slice(FIRST_JOBS).map(toRow)}</ul>
                    </details>
                  )}
                </>
              )}
            </section>
            <section className="min-w-0">
              <h2 className="mb-2">By company</h2>
              <Table caption="Students sent and offers, by company">
                <thead>
                  <tr>
                    <th scope="col">Company</th>
                    <th scope="col" data-number>
                      Sent
                    </th>
                    <th scope="col" data-number>
                      Offers
                    </th>
                    <th scope="col" data-number>
                      Per 10
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {byCompany.map((row) => (
                    <tr key={row.companyId}>
                      <th scope="row">
                        <Link href={`/admin/companies/${row.companyId}`}>{row.company}</Link>
                      </th>
                      <td data-number>
                        <PeopleCount of={{ ...behind(`Sent to ${row.company}`, row.entryIds), leaveOut: ["COMPANY"] }}>{row.sent}</PeopleCount>
                      </td>
                      <td data-number>{row.offers}</td>
                      <td data-number>{row.per10 === null ? <span className="text-soft">Too few</span> : row.per10.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </section>
          </div>
        </>
      )}
    </DashboardPage>
  );
}

const toRow = ({ id, company, title, count }: { id: string; company: string; title: string; count: number }) => (
  <li key={id} className="flex justify-between gap-4 border-b border-line py-2">
    <Link href={`/admin/jobs/${id}/outcomes`}>
      {company}, {title}
    </Link>
    <span className="tabular-nums">{count}</span>
  </li>
);
