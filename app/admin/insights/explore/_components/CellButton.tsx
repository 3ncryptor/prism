"use client";

import { useState } from "react";
import { usePeoplePanel } from "@/app/admin/insights/_components/PeoplePanel";
import { postJson } from "@/lib/http/postJson";
import type { Cell } from "@/lib/insights/table";
import type { ExplainInput, Question } from "@/lib/schemas/insights";
import type { ExploreCell } from "@/lib/services/exploreService";

interface CellButtonProps {
  question: Question;
  cell: Cell;
  /** Such as "CSE, 7.5 to 8.5". */
  title: string;
  children: string;
}

const FACT_OF: Partial<Record<Question["rows"], ExplainInput["leaveOut"][number]>> = { BRANCH: "BRANCH", CGPA: "CGPA", ROLE: "RESUME_ROLE" };

/** One number of the table. It fetches its students when it is opened, because a table can have 1,500 cells. */
export function CellButton({ question, cell, title, children }: CellButtonProps) {
  const openPanel = usePeoplePanel();
  const [state, setState] = useState<"IDLE" | "LOADING" | "FAILED">("IDLE");

  async function open() {
    setState("LOADING");
    const result = await postJson<ExploreCell>("/api/admin/insights/query", { ...question, cell });
    setState(result.ok ? "IDLE" : "FAILED");
    if (!result.ok) return;
    const wanted = new Set(result.data.studentIds);
    openPanel({
      title,
      studentIds: result.data.studentIds,
      rows: result.data.people.filter(({ id }) => wanted.has(id)).map(({ id, name, email, branch }) => [id, name, email, branch]),
      leaveOut: [question.rows, question.columns].flatMap((split) => (split && FACT_OF[split]) ?? []),
    });
  }

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={`${children}, ${title}`}
      aria-busy={state === "LOADING"}
      onClick={open}
      className="block min-h-8 w-full cursor-pointer whitespace-nowrap rounded-md px-2 text-right tabular-nums hover:bg-hover aria-busy:opacity-60"
    >
      {state === "FAILED" ? "Try again" : children}
    </button>
  );
}
