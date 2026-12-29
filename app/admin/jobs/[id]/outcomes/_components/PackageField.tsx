"use client";

import { useState } from "react";
import { recordOutcome } from "@/app/admin/jobs/[id]/outcomes/_components/recordOutcome";

interface PackageFieldProps {
  jobId: string;
  studentId: string;
  name: string;
  saved: number | null;
}

/** Saves itself when the field is left, or with Enter. Empty means not known. */
export function PackageField({ jobId, studentId, name, saved }: PackageFieldProps) {
  const [text, setText] = useState(saved === null ? "" : String(saved));
  const [kept, setKept] = useState(text);
  const [state, setState] = useState<string | null>(null);

  async function save() {
    const wanted = text.trim();
    if (wanted === kept) return;
    const lakhs = wanted === "" ? null : Number(wanted);
    if (Number.isNaN(lakhs)) return setState("Enter a number.");
    setState("Saving…");
    const result = await recordOutcome(jobId, { studentIds: [studentId] }, "ACCEPTED", { lakhs });
    if (result.ok) setKept(wanted);
    setState(result.ok ? "Saved" : (result.error.fields?.lakhs ?? result.error.message));
  }

  return (
    <>
      <input
        className="min-h-(--control) w-24 rounded-lg border border-line-strong bg-float px-2 text-right tabular-nums placeholder:text-soft"
        aria-label={`Package of ${name}, in lakh a year`}
        inputMode="decimal"
        placeholder="Not given"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => void save()}
        onKeyDown={(event) => event.key === "Enter" && void save()}
      />
      <span role="status" className="block text-small text-soft">
        {state}
      </span>
    </>
  );
}
