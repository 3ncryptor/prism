"use client";

import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { BRANCHES } from "@/lib/config/branches";

const OTHER = "OTHER";

interface BranchFieldProps {
  saved: string | null;
  error?: string;
}

/** A list, because a rule for "CSE" must recognise the student's branch however they would write it. */
export function BranchField({ saved, error }: BranchFieldProps) {
  const isOther = saved !== null && !Object.hasOwn(BRANCHES, saved);
  const [choice, setChoice] = useState(isOther ? OTHER : (saved ?? ""));

  return (
    <>
      <Select label="Branch" name="branch" value={choice} onChange={(event) => setChoice(event.target.value)} error={error}>
        <option value="">Not given</option>
        {Object.entries(BRANCHES).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
        <option value={OTHER}>Another branch</option>
      </Select>
      {choice === OTHER && <Input label="Your branch" name="otherBranch" maxLength={100} defaultValue={isOther ? saved : ""} />}
    </>
  );
}
