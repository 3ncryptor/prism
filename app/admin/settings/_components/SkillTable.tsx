"use client";

import { useState } from "react";
import Link from "next/link";
import { findSkills } from "@/app/admin/settings/_components/findSkills";
import { EmptyState } from "@/components/layout/EmptyState";
import { Button, ButtonLink } from "@/components/ui/Button";
import { SearchBox } from "@/components/ui/SearchBox";
import { Table } from "@/components/ui/Table";
import type { SkillRow } from "@/lib/services/skillService";

const PAGE = 25;
/** On a phone a row is a card, where an empty line says nothing. */
const NONE = "max-sm:hidden!";

export function SkillTable({ skills }: { skills: SkillRow[] }) {
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const found = findSkills(skills, search);
  const shown = found.slice(0, limit);

  return (
    <>
      <div className="mt-6 mb-4 flex flex-wrap justify-between gap-2">
        <SearchBox label={`Search ${skills.length} skills`} value={search} onChange={setSearch} />
        <ButtonLink look="main" href="/admin/settings?add=">
          Add a skill
        </ButtonLink>
      </div>
      {found.length === 0 ? (
        <EmptyState title="No skill matches" action={<Button onClick={() => setSearch("")}>Clear search</Button>}>
          Nothing on the list is written &quot;{search.trim()}&quot;. You can add it as a skill.
        </EmptyState>
      ) : (
        <Table caption="Skills" stacks>
          <thead>
            <tr>
              <th scope="col">Skill</th>
              <th scope="col">Also written as</th>
              <th scope="col">Implies</th>
              <th scope="col" data-number>
                Used in jobs
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ name, label, aliases, implies, jobs }) => (
              <tr key={name}>
                <th scope="row">
                  <Link href={{ pathname: "/admin/settings", query: { edit: name } }}>{label}</Link>
                </th>
                <td className={aliases.length === 0 ? NONE : undefined}>{aliases.join(", ")}</td>
                <td data-label="Implies" className={implies.length === 0 ? NONE : undefined}>
                  {implies.join(", ")}
                </td>
                <td data-number data-label="Jobs">
                  {jobs}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <div className="mt-2 flex items-center justify-between gap-4">
        <p role="status" className="text-small text-soft">
          {found.length > 0 && `${shown.length} of ${found.length}`}
        </p>
        {found.length > shown.length && <Button onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
      </div>
    </>
  );
}
