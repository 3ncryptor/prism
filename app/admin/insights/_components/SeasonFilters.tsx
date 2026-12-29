"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { BRANCHES } from "@/lib/config/branches";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { OTHER_BRANCH } from "@/lib/schemas/studentList";
import { UNKNOWN_SEASON, type InsightFilter, type Season } from "@/lib/schemas/insights";
import type { SeasonChoice } from "@/lib/services/seasonService";

interface SeasonFiltersProps {
  filter: InsightFilter;
  season: Season;
  seasons: SeasonChoice[];
  companies: { id: string; name: string }[];
}

/** One filter for all pages of the Dashboard. It is in the address, so a view can be shared. */
export function SeasonFilters({ filter, season, seasons, companies }: SeasonFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [isLoading, startLoading] = useTransition();
  const { branch, role, company, from, to } = filter;
  const used = [branch, role, company, from, to].filter(Boolean).length;
  const [isOpen, setIsOpen] = useState(used > 0);

  function show(name: keyof InsightFilter, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    startLoading(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  }

  return (
    <div className="mt-4" aria-busy={isLoading}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="[&>div]:mt-0 [&_label]:sr-only">
          <Select label="Season" value={String(season)} onChange={(event) => show("season", event.target.value)}>
            {seasons.length === 0 && <option value={String(season)}>No students yet</option>}
            {seasons.map((one) => (
              <option key={one.season} value={String(one.season)}>
                {one.season === UNKNOWN_SEASON ? "No year given" : `${one.season} season`}, {one.students} students
              </option>
            ))}
          </Select>
        </div>
        <Button aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          Filters{used > 0 && `, ${used} in use`}
        </Button>
        {used > 0 && (
          <ButtonLink look="quiet" href={filter.season ? `${pathname}?season=${filter.season}` : pathname} scroll={false}>
            Clear
          </ButtonLink>
        )}
      </div>
      {isOpen && (
        <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3 lg:grid-cols-5">
          <Select label="Branch" value={branch ?? ""} onChange={(event) => show("branch", event.target.value)}>
            <option value="">All branches</option>
            {Object.keys(BRANCHES).map((value) => (
              <option key={value}>{value}</option>
            ))}
            <option value={OTHER_BRANCH}>Other branches</option>
          </Select>
          <Select label="Role of the job" value={role ?? ""} onChange={(event) => show("role", event.target.value)}>
            <option value="">All roles</option>
            {Object.entries(RESUME_ROLES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select label="Company" value={company ?? ""} onChange={(event) => show("company", event.target.value)}>
            <option value="">All companies</option>
            {companies.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
          <Input label="Jobs from" type="date" value={from ?? ""} max={to} onChange={(event) => show("from", event.target.value)} />
          <Input label="Jobs up to" type="date" value={to ?? ""} min={from} onChange={(event) => show("to", event.target.value)} />
        </div>
      )}
    </div>
  );
}
