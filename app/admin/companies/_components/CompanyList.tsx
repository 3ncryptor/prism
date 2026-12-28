"use client";

import { useState } from "react";
import Link from "next/link";
import { findCompanies, type Filter, type SortKey, type View } from "@/app/admin/companies/_components/findCompanies";
import { SortHeading } from "@/app/admin/companies/_components/SortHeading";
import { Table } from "@/components/ui/Table";
import { Toggle, ToggleGroup } from "@/components/ui/Toggle";
import { timeAgo } from "@/lib/format/timeAgo";
import type { CompanyRow } from "@/lib/services/companyService";
import styles from "./CompanyList.module.css";

const FILTERS: Record<Filter, string> = { ALL: "All", OPEN: "Open jobs", QUIET: "Quiet for 30 days" };

function whatWaits({ toApprove, drafting, failed }: CompanyRow): string {
  const parts = [
    toApprove > 0 && `${toApprove} to approve`,
    drafting > 0 && `${drafting} being drafted`,
    failed > 0 && `${failed} not drafted`,
  ];
  return parts.filter(Boolean).join(", ") || "-";
}

/** `now` comes from the server, so both sides write the same times. */
export function CompanyList({ companies, now }: { companies: CompanyRow[]; now: Date }) {
  const [view, setView] = useState<View>({ search: "", filter: "ALL", sortBy: "lastActivityAt", isReversed: false });
  const shown = findCompanies(companies, view, now);

  const sort = (sortBy: SortKey) => setView({ ...view, sortBy, isReversed: view.sortBy === sortBy && !view.isReversed });
  const heading = (sortBy: SortKey) => ({
    onSort: () => sort(sortBy),
    // Names start at A and numbers at the largest, so "not reversed" means a different direction for each.
    direction: view.sortBy !== sortBy ? undefined : view.isReversed === (sortBy === "name") ? ("descending" as const) : ("ascending" as const),
  });

  return (
    <>
      <div className={styles.tools}>
        <input
          type="search"
          aria-label="Search companies"
          placeholder="Search companies"
          value={view.search}
          onChange={(event) => setView({ ...view, search: event.target.value })}
        />
        <ToggleGroup label="Show">
          {(Object.keys(FILTERS) as Filter[]).map((filter) => (
            <Toggle key={filter} isOn={view.filter === filter} onClick={() => setView({ ...view, filter })}>
              {FILTERS[filter]}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      <Table caption="Companies" stacks>
        <thead>
          <tr>
            <SortHeading {...heading("name")}>Company</SortHeading>
            <SortHeading {...heading("jobs")} isNumber>
              Jobs
            </SortHeading>
            <SortHeading {...heading("openJobs")} isNumber>
              Open
            </SortHeading>
            <th scope="col" className={styles.waits}>
              Checklists
            </th>
            <SortHeading {...heading("lastActivityAt")} isNumber>
              Last activity
            </SortHeading>
          </tr>
        </thead>
        <tbody>
          {shown.map((company) => (
            <tr key={company.id}>
              <th scope="row">
                <Link href={`/admin/companies/${company.id}`}>{company.name}</Link>
              </th>
              <td data-number data-label="Jobs">
                {company.jobs}
              </td>
              <td data-number data-label="Open">
                {company.openJobs}
              </td>
              <td data-label="Checklists" className={styles.waits}>
                {whatWaits(company)}
              </td>
              <td data-number data-label="Last activity">
                {timeAgo(company.lastActivityAt, now)}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p role="status" className={shown.length === companies.length ? "visually-hidden" : `muted small ${styles.count}`}>
        {shown.length === 0 ? "No company matches." : `${shown.length} of ${companies.length} companies.`}
      </p>
    </>
  );
}
