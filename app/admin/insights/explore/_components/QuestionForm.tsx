"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { withFilter } from "@/lib/insights/filterAddress";
import { changeMeasure, MEASURE_WORDS, SHOW_WORDS, SPLIT_WORDS, toParams } from "@/lib/insights/questionWords";
import { Select } from "@/components/ui/Select";
import { ALLOWED, MEASURES, type Measure, type Split } from "@/lib/insights/measures";
import type { InsightFilter, Question } from "@/lib/schemas/insights";

/** Three choices build any table: what to count, the rows and the columns. Only choices that make sense together are offered. */
export function QuestionForm({ question, filter }: { question: Question; filter: InsightFilter }) {
  const router = useRouter();
  const [isLoading, startLoading] = useTransition();
  const { measure, show, rows, columns, hasResume } = question;
  const { shows, splits } = ALLOWED[measure];
  const ask = (next: Question) =>
    startLoading(() => router.replace(withFilter("/admin/insights/explore", filter, toParams(next)), { scroll: false }));
  const setRows = (next: Split) => ask({ ...question, rows: next, columns: columns === next ? null : columns });

  return (
    <div aria-busy={isLoading} className="mt-6 grid grid-cols-2 gap-x-4 rounded-xl bg-sunk px-4 pb-4 sm:grid-cols-3 lg:grid-cols-5">
      <Select label="Count" value={measure} onChange={(event) => ask(changeMeasure(question, event.target.value as Measure))}>
        {MEASURES.map((value) => (
          <option key={value} value={value}>
            {MEASURE_WORDS[value]}
          </option>
        ))}
      </Select>
      <Select label="Show" value={show} onChange={(event) => ask({ ...question, show: event.target.value as Question["show"] })}>
        {shows.map((value) => (
          <option key={value} value={value}>
            {SHOW_WORDS[value]}
          </option>
        ))}
      </Select>
      <Select label="Rows" value={rows} onChange={(event) => setRows(event.target.value as Split)}>
        {splits.map((value) => (
          <option key={value} value={value}>
            {SPLIT_WORDS[value]}
          </option>
        ))}
      </Select>
      <Select label="Columns" value={columns ?? ""} onChange={(event) => ask({ ...question, columns: (event.target.value || null) as Split | null })}>
        <option value="">None</option>
        {splits
          .filter((value) => value !== rows)
          .map((value) => (
            <option key={value} value={value}>
              {SPLIT_WORDS[value]}
            </option>
          ))}
      </Select>
      <Select
        label="Students"
        value={hasResume === undefined ? "" : hasResume ? "yes" : "no"}
        onChange={(event) => ask({ ...question, hasResume: event.target.value === "" ? undefined : event.target.value === "yes" })}
      >
        <option value="">Everyone</option>
        <option value="yes">With a resume</option>
        <option value="no">Without a resume</option>
      </Select>
    </div>
  );
}
