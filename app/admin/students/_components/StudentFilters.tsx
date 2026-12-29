"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toQuery } from "@/app/admin/students/_components/query";
import { Button } from "@/components/ui/Button";
import { SearchBox } from "@/components/ui/SearchBox";
import { Select } from "@/components/ui/Select";
import { Toggle, ToggleGroup } from "@/components/ui/Toggle";
import { BRANCHES } from "@/lib/config/branches";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { OTHER_BRANCH, type StudentFilter, type StudentView } from "@/lib/schemas/studentList";
import type { SkillName } from "@/lib/skills";

const TYPING_PAUSE_MS = 300;
/** The dots above filter by placement. */
const VIEWS: [StudentView, string][] = [
  ["ALL", "All"],
  ["NOT_SHORTLISTED", "Never shortlisted"],
  ["NO_RESUME", "No resume"],
];
const CGPA_STEPS = ["9", "8.5", "8", "7.5", "7", "6.5", "6"];

interface StudentFiltersProps {
  filter: StudentFilter;
  counts: Record<StudentView, number>;
  hasShortlists: boolean;
  skills: SkillName[];
}

export function StudentFilters({ filter, counts, hasShortlists, skills }: StudentFiltersProps) {
  const router = useRouter();
  const [isLoading, startLoading] = useTransition();
  const { role, skill, branch, minCgpa, maxCgpa } = filter;
  const used = [role, skill, branch, minCgpa, maxCgpa].filter((value) => value !== undefined).length;
  const [isOpen, setIsOpen] = useState(used > 0);
  const [search, setSearch] = useState(filter.q ?? "");
  const [inAddress, setInAddress] = useState(filter.q);
  if (inAddress !== filter.q) {
    setInAddress(filter.q);
    // "Clear filters" empties the address. An address that lags behind the typing must not undo it.
    if (!filter.q) setSearch("");
  }
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(typing.current), []);

  function show(change: Partial<Record<keyof StudentFilter, string>>) {
    clearTimeout(typing.current);
    const query = toQuery({ ...filter, q: search.trim(), ...change } as Partial<StudentFilter>);
    startLoading(() => router.replace(`/admin/students${query && `?${query}`}`, { scroll: false }));
  }

  function handleSearch(value: string) {
    setSearch(value);
    clearTimeout(typing.current);
    typing.current = setTimeout(() => show({ q: value.trim() }), TYPING_PAUSE_MS);
  }

  return (
    <div className="mt-6 mb-3.5 flex flex-wrap items-center gap-x-4 gap-y-2.5" aria-busy={isLoading}>
      <SearchBox label="Search by name" value={search} onChange={handleSearch} />
      <ToggleGroup label="Show">
        {VIEWS.filter(([view]) => view !== "NOT_SHORTLISTED" || hasShortlists).map(([view, label]) => (
          <Toggle key={view} isOn={filter.view === view} onClick={() => show({ view })}>
            {label} {counts[view]}
          </Toggle>
        ))}
      </ToggleGroup>
      <Button aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        More filters{used > 0 && `, ${used} in use`}
      </Button>
      {isOpen && (
        <div className="grid w-full grid-cols-2 gap-x-3.5 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
          <Select label="Role" value={role ?? ""} onChange={(event) => show({ role: event.target.value })}>
            <option value="">Any role</option>
            {Object.entries(RESUME_ROLES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select label="Skill in the resume" value={skill ?? ""} onChange={(event) => show({ skill: event.target.value })}>
            <option value="">Any skill</option>
            {skills.map(({ name, label }) => (
              <option key={name} value={name}>
                {label}
              </option>
            ))}
          </Select>
          <Select label="Branch" value={branch ?? ""} onChange={(event) => show({ branch: event.target.value })}>
            <option value="">Any branch</option>
            {Object.keys(BRANCHES).map((value) => (
              <option key={value}>{value}</option>
            ))}
            <option value={OTHER_BRANCH}>Other branches</option>
          </Select>
          <CgpaSelect label="CGPA from" value={minCgpa} onChange={(value) => show({ minCgpa: value })} />
          <CgpaSelect label="CGPA up to" value={maxCgpa} onChange={(value) => show({ maxCgpa: value })} />
        </div>
      )}
    </div>
  );
}

interface CgpaSelectProps {
  label: string;
  value: number | undefined;
  onChange: (value: string) => void;
}

function CgpaSelect({ label, value, onChange }: CgpaSelectProps) {
  const chosen = value === undefined ? "" : String(value);
  // An address may hold a number that is not one of the steps.
  const steps = !chosen || CGPA_STEPS.includes(chosen) ? CGPA_STEPS : [chosen, ...CGPA_STEPS];
  return (
    <Select label={label} value={chosen} onChange={(event) => onChange(event.target.value)}>
      <option value="">Any</option>
      {steps.map((step) => (
        <option key={step}>{step}</option>
      ))}
    </Select>
  );
}
