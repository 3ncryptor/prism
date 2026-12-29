"use client";

import { useState } from "react";
import Link from "next/link";
import { findCompanies, type Filter, type SortKey, type View } from "@/app/admin/companies/_components/findCompanies";
import { SortHeading } from "@/app/admin/companies/_components/SortHeading";
import { CompanyMark } from "@/components/shared/CompanyMark";
import { SearchBox } from "@/components/ui/SearchBox";
import { Table } from "@/components/ui/Table";
import { Toggle, ToggleGroup } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import { timeAgo } from "@/lib/format/timeAgo";
import type { CompanyRow } from "@/lib/services/companyService";

const FILTERS: Record<Filter, string> = { ALL: "All", OPEN: "Open jobs", QUIET: "Quiet for 30 days" };
const NUMBERS: { key: SortKey; heading: string; show: (company: CompanyRow, now: Date) => string | number }[] = [
  { key: "jobs", heading: "Jobs", show: ({ jobs }) => jobs },
  { key: "openJobs", heading: "Open", show: ({ openJobs }) => openJobs },
  { key: "sent", heading: "Sent", show: ({ sent }) => sent },
  { key: "offers", heading: "Offers", show: ({ offers }) => offers },
  { key: "daysToShortlist", heading: "Days to list", show: ({ daysToShortlist }) => daysToShortlist ?? "None sent" },
  { key: "lastActivityAt", heading: "Last activity", show: ({ lastActivityAt }, now) => timeAgo(lastActivityAt, now) },
];

/** What the criteria of its open jobs wait for. Empty when nothing waits. */
function whatWaits({ toApprove, drafting, failed }: CompanyRow): string {
  const parts = [
    toApprove > 0 && `${toApprove} criteria to approve`,
    drafting > 0 && `${drafting} being drafted`,
    failed > 0 && `${failed} not drafted`,
  ];
  return parts.filter(Boolean).join(", ");
}

/** `now` comes from the server, so both sides write the same times. */
export function CompanyList({ companies, now }: { companies: CompanyRow[]; now: Date }) {
  const [view, setView] = useState<View>({ search: "", filter: "ALL", sortBy: "lastActivityAt", isReversed: false });
  const shown = findCompanies(companies, view, now);

  const heading = (sortBy: SortKey) => ({
    onSort: () => setView({ ...view, sortBy, isReversed: view.sortBy === sortBy && !view.isReversed }),
    // Names start at A and numbers at the largest, so "not reversed" means a different direction for each.
    direction: view.sortBy !== sortBy ? undefined : view.isReversed === (sortBy === "name") ? ("descending" as const) : ("ascending" as const),
  });

  return (
    <>
      <div className="mt-5 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <SearchBox label="Search companies" value={view.search} onChange={(search) => setView({ ...view, search })} />
        <ToggleGroup label="Show">
          {(Object.keys(FILTERS) as Filter[]).map((filter) => (
            <Toggle key={filter} isOn={view.filter === filter} onClick={() => setView({ ...view, filter })}>
              {FILTERS[filter]}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      {shown.length > 0 && (
        <Table caption="Companies" stacks>
          <thead>
            <tr>
              <SortHeading {...heading("name")}>Company</SortHeading>
              {NUMBERS.map(({ key, heading: words }) => (
                <SortHeading key={key} {...heading(key)} isNumber>
                  {words}
                </SortHeading>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((company) => {
              const waits = whatWaits(company);
              return (
                <tr key={company.id}>
                  <th scope="row">
                    <span className="flex items-center gap-2.5">
                      <CompanyMark name={company.name} />
                      <span className="min-w-0 wrap-anywhere">
                        <Link href={`/admin/companies/${company.id}`}>{company.name}</Link>
                        {waits && <span className="block text-small font-normal text-soft">{waits}</span>}
                      </span>
                    </span>
                  </th>
                  {NUMBERS.map(({ key, heading: words, show }) => (
                    <td key={key} data-number data-label={words} className={cn(show(company, now) === "None sent" && "text-soft")}>
                      {show(company, now)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
      <p role="status" className={shown.length === companies.length ? "visually-hidden" : "mt-3 text-small text-soft"}>
        {shown.length === 0 ? "No company matches." : `${shown.length} of ${companies.length} companies.`}
      </p>
    </>
  );
}
