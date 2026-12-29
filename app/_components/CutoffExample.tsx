"use client";

import { useState } from "react";
import { Slider } from "@/components/ui/Slider";

/** Made-up: how many of 280 students have at least this CGPA, for each half point. */
const CAN_APPLY = [
  [6, 246],
  [6.5, 208],
  [7, 163],
  [7.5, 119],
  [8, 71],
  [8.5, 34],
  [9, 11],
] as const;
const STEP = 0.1;

/** Between two half points the count follows a straight line. */
function countAt(cgpa: number): number {
  const index = Math.min(Math.floor((cgpa - 6) * 2), CAN_APPLY.length - 2);
  const [from, more] = CAN_APPLY[index];
  const [to, fewer] = CAN_APPLY[index + 1];
  return Math.round(more + ((cgpa - from) / (to - from)) * (fewer - more));
}

export function CutoffExample() {
  const [cgpa, setCgpa] = useState(8);
  return (
    <div className="grid items-center gap-8 sm:grid-cols-2 sm:gap-16">
      <p className="max-w-[48ch] text-medium text-soft">
        Move the CGPA and watch who comes back. Here, asking for 7.5 in place of 8.0 lets {countAt(7.5) - countAt(8)} more students apply. That is a
        number you can take to the company.
      </p>
      <div className="rounded-2xl bg-sunk p-6">
        <div className="flex items-center justify-between font-medium">
          <label htmlFor="example-cgpa">CGPA at least</label>
          <output htmlFor="example-cgpa" className="tabular-nums">
            {cgpa.toFixed(1)}
          </output>
        </div>
        <Slider id="example-cgpa" value={cgpa} min={6} max={9} step={STEP} onChange={setCgpa} className="mt-2" />
        <p className="mt-4 flex items-baseline gap-2">
          <span className="text-figure font-semibold tracking-tight tabular-nums">{countAt(cgpa)}</span>
          <span className="text-soft">of 280 made-up students can apply</span>
        </p>
      </div>
    </div>
  );
}
