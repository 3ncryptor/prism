"use client";

import { useState } from "react";
import Link from "next/link";
import { describeFilter } from "@/app/admin/students/_components/describeFilter";
import { PlacementChip } from "@/components/shared/PlacementChip";
import { EmptyState } from "@/components/layout/EmptyState";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Message, Status } from "@/components/ui/Status";
import { cn } from "@/lib/cn";
import { Table } from "@/components/ui/Table";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { callApi } from "@/lib/http/postJson";
import type { StudentFilter } from "@/lib/schemas/studentList";
import type { ResumeState, StudentList, StudentRow } from "@/lib/services/studentListService";

const RESUME: Record<ResumeState, { tone: "good" | "warning" | "bad"; words: string }> = {
  GOOD: { tone: "good", words: "Good" },
  NEW: { tone: "good", words: "New" },
  THIN: { tone: "warning", words: "Proof thin" },
  MISSING: { tone: "bad", words: "Missing" },
};

interface StudentTableProps {
  query: string;
  first: StudentList;
  filter: StudentFilter;
}

export function StudentTable({ query, first, filter }: StudentTableProps) {
  const [students, setStudents] = useState(first.students);
  const [cursor, setCursor] = useState(first.cursor);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string>();

  async function showMore() {
    setError(undefined);
    setIsLoading(true);
    const result = await callApi<StudentList>("GET", `/api/admin/students?${query}${query && "&"}cursor=${cursor}`);
    setIsLoading(false);
    if (!result.ok) return setError(result.error.message);
    setStudents([...students, ...result.data.students]);
    setCursor(result.data.cursor);
  }

  function tick(id: string, isTicked: boolean) {
    setTicked(new Set(isTicked ? [...ticked, id] : [...ticked].filter((other) => other !== id)));
  }

  if (students.length === 0) {
    const inUse = describeFilter(filter);
    return inUse ? (
      <EmptyState title="No students match" action={<ButtonLink href="/admin/students">Clear filters</ButtonLink>}>
        Filters in use: {inUse}.
      </EmptyState>
    ) : (
      <EmptyState title="No students yet">Students appear here when they sign up.</EmptyState>
    );
  }

  return (
    <>
      <Table caption="Students" stacks>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Select</span>
            </th>
            <th scope="col">Student</th>
            <th scope="col">Branch</th>
            <th scope="col" data-number>
              CGPA
            </th>
            <th scope="col">Roles</th>
            {first.hasShortlists && (
              <th scope="col" data-number>
                Shortlisted
              </th>
            )}
            <th scope="col">Placement</th>
            <th scope="col">Resume</th>
          </tr>
        </thead>
        <tbody>
          {students.map((student) => (
            <Row key={student.id} student={student} hasShortlists={first.hasShortlists} isTicked={ticked.has(student.id)} onTick={tick} />
          ))}
        </tbody>
      </Table>
      <div className="mt-2.5 flex items-center justify-between gap-4">
        <p role="status" className="text-small text-soft">
          {students.length} of {first.counts[filter.view]}
        </p>
        {cursor && (
          <Button disabled={isLoading} onClick={() => void showMore()}>
            {isLoading ? "Loading…" : "Show more"}
          </Button>
        )}
      </div>
      {error && <Message tone="bad">{error}</Message>}
      {ticked.size > 0 && <Selection chosen={students.filter(({ id }) => ticked.has(id))} onClear={() => setTicked(new Set())} />}
    </>
  );
}

interface RowProps {
  student: StudentRow;
  hasShortlists: boolean;
  isTicked: boolean;
  onTick: (id: string, isTicked: boolean) => void;
}

function Row({ student, hasShortlists, isTicked, onTick }: RowProps) {
  const { id, name, branch, cgpa, roles, suggestedRoles, shortlisted, status, resume } = student;
  const labels = (list: StudentRow["roles"]) => list.map((role) => RESUME_ROLES[role]).join(", ");
  const { tone, words } = RESUME[resume];

  return (
    <tr className="max-sm:relative">
      <td className="w-8.5 max-sm:absolute max-sm:top-2 max-sm:right-0 max-sm:w-auto">
        <input
          type="checkbox"
          className="size-4.5 accent-accent"
          aria-label={`Select ${name}`}
          checked={isTicked}
          onChange={(event) => onTick(id, event.target.checked)}
        />
      </td>
      <th scope="row" className="wrap-anywhere max-sm:pr-8.5!">
        <Link href={`/admin/students/${id}`}>{name}</Link>
      </th>
      <td className={cn(!branch && "max-sm:hidden!")}>{branch}</td>
      <td data-number data-label="CGPA">
        {cgpa ?? <span className="text-soft">not given</span>}
      </td>
      <td className={cn(roles.length + suggestedRoles.length === 0 && "max-sm:hidden!")}>
        {labels(roles)}
        {suggestedRoles.length > 0 && (
          <span className="text-soft">
            {roles.length > 0 && ", "}
            {labels(suggestedRoles)} suggested
          </span>
        )}
      </td>
      {hasShortlists && (
        <td data-number data-label="Shortlisted">
          {shortlisted}
        </td>
      )}
      <td>
        <PlacementChip status={status} />
      </td>
      <td data-label="Resume">
        <Status tone={tone}>{words}</Status>
      </td>
    </tr>
  );
}

function Selection({ chosen, onClear }: { chosen: StudentRow[]; onClear: () => void }) {
  const [answer, setAnswer] = useState<{ tone: "good" | "bad"; words: string }>();
  const count = chosen.length === 1 ? "1 student" : `${chosen.length} students`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(chosen.map(({ email }) => email).join(", "));
      setAnswer({ tone: "good", words: `Emails of ${count} copied. Paste them in the Bcc field.` });
    } catch {
      setAnswer({ tone: "bad", words: "The browser did not allow copying. Export a CSV instead." });
    }
  }

  return (
    <section
      aria-label="Selected students"
      className="sticky bottom-2 z-20 max-frame:bottom-[calc(var(--tabbar)+8px)] mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl bg-float px-4 py-2.5 shadow-float"
    >
      <p>{count} selected</p>
      <Button onClick={() => void copy()}>Copy emails</Button>
      <Button look="text" onClick={onClear}>
        Clear
      </Button>
      {answer && <Message tone={answer.tone}>{answer.words}</Message>}
    </section>
  );
}
