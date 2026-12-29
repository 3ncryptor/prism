"use client";

import { useState } from "react";
import { PeopleButton, type PeopleOf } from "@/app/admin/insights/_components/PeoplePanel";

export interface Slice {
  key: string;
  label: string;
  color: string;
  people: PeopleOf;
}

const RADIUS = 40;
const LENGTH = 2 * Math.PI * RADIUS;
const GAP = 1.6;

/** Parts of one whole. The list beside it carries the numbers, and the middle says the part under the pointer. */
export function Donut({ slices }: { slices: Slice[] }) {
  const [current, setCurrent] = useState(slices[0].key);
  const total = slices.reduce((sum, { people }) => sum + people.studentIds.length, 0);
  const shown = slices.find(({ key }) => key === current) ?? slices[0];
  const starts = slices.map((_, index) => slices.slice(0, index).reduce((sum, { people }) => sum + people.studentIds.length, 0));
  const share = (count: number) => (total > 0 ? count / total : 0);

  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-4">
      <div aria-hidden="true" className="relative size-40 flex-none">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90">
          {slices.map(({ key, color, people }, index) => {
            const part = share(people.studentIds.length) * LENGTH;
            if (part === 0) return null;
            return (
              <circle
                key={key}
                cx="50"
                cy="50"
                r={RADIUS}
                fill="none"
                strokeWidth={key === shown.key ? 13 : 11}
                strokeDasharray={`${Math.max(0.6, part - GAP)} ${LENGTH}`}
                strokeDashoffset={-share(starts[index]) * LENGTH}
                className="transition-[stroke-width] duration-150 ease-out"
                style={{ stroke: color }}
                onPointerEnter={() => setCurrent(key)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <b className="text-large font-semibold tabular-nums">{shown.people.studentIds.length}</b>
          <span className="text-small text-soft">{shown.label}</span>
        </div>
      </div>
      <ul className="min-w-40 flex-1">
        {slices.map(({ key, label, color, people }) => (
          <li key={key} className="border-b border-line last:border-0" onPointerEnter={() => setCurrent(key)}>
            <PeopleButton of={people} onFocus={() => setCurrent(key)} className="flex w-full items-center gap-2 py-2">
              <span aria-hidden="true" className="size-2 rounded-full" style={{ background: color }} />
              <span className="flex-1">{label}</span>
              <b className="font-semibold tabular-nums">{people.studentIds.length}</b>
              <span className="w-10 text-right text-soft tabular-nums">{Math.round(100 * share(people.studentIds.length))}%</span>
            </PeopleButton>
          </li>
        ))}
      </ul>
    </div>
  );
}
