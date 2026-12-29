"use client";

import { useState, type PointerEvent } from "react";

export interface TrendPoint {
  /** Days since the first day of the chart. */
  at: number;
  soFar: number;
}

interface TrendChartProps {
  /** For screen readers: what the lines show. */
  label: string;
  thisSeason: TrendPoint[];
  lastSeason: TrendPoint[];
  /** The last day of the chart, and today. */
  days: number;
  today: number;
  months: { at: number; label: string }[];
  firstDay: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const dayName = (first: string, at: number) =>
  new Date(Date.parse(first) + at * DAY_MS).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** The number stays until the next day on which someone accepted, so the line is a staircase. */
const toPath = (points: TrendPoint[], end: number, x: (at: number) => number, y: (count: number) => number) =>
  points.reduce((path, { at, soFar }) => `${path}H${x(at)}V${y(soFar)}`, `M0 ${y(0)}`) + `H${x(end)}`;

const countAt = (points: TrendPoint[], at: number) => points.findLast((point) => point.at <= at)?.soFar ?? 0;

/** Placed so far, this season against the last, on one calendar. */
export function TrendChart({ label, thisSeason, lastSeason, days, today, months, firstDay }: TrendChartProps) {
  const [pointed, setPointed] = useState<number | null>(null);
  const most = Math.max(1, thisSeason.at(-1)?.soFar ?? 0, lastSeason.at(-1)?.soFar ?? 0);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((size) => most / size <= 4) ?? 1000;
  const top = Math.ceil(most / step) * step;
  const x = (at: number) => (100 * at) / days;
  const y = (count: number) => 100 - (100 * count) / top;
  const end = Math.min(today, days);
  const lines = Array.from({ length: top / step + 1 }, (_, index) => index * step);

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    setPointed(Math.max(0, Math.min(days, Math.round((days * (event.clientX - left)) / width))));
  };

  return (
    <div className="mt-4">
      <ul className="flex flex-wrap gap-x-6 gap-y-1 text-small">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-data-2" />
          This season, {countAt(thisSeason, end)}
        </li>
        {lastSeason.length > 0 && (
          <li className="flex items-center gap-2 text-soft">
            <span aria-hidden="true" className="w-4 border-t-2 border-dotted border-soft" />
            Last season, {countAt(lastSeason, end)} by this day
          </li>
        )}
      </ul>
      <div className="mt-4 grid grid-cols-[2rem_minmax(0,1fr)]">
        <div aria-hidden="true" className="relative h-48 text-small text-soft tabular-nums">
          {lines.map((count) => (
            <span key={count} className="absolute right-2 -translate-y-1/2" style={{ top: `${y(count)}%` }}>
              {count}
            </span>
          ))}
        </div>
        <div className="relative h-48 touch-pan-y" onPointerMove={follow} onPointerLeave={() => setPointed(null)}>
          <svg role="img" aria-label={label} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {lines.map((count) => (
              <path key={count} d={`M0 ${y(count)}H100`} vectorEffect="non-scaling-stroke" className="stroke-line" />
            ))}
            {lastSeason.length > 0 && (
              <path
                d={toPath(lastSeason, days, x, y)}
                fill="none"
                vectorEffect="non-scaling-stroke"
                strokeWidth="2"
                strokeDasharray="2 5"
                strokeLinecap="round"
                className="stroke-soft"
              />
            )}
            <path
              d={toPath(thisSeason, end, x, y)}
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth="2"
              strokeLinejoin="round"
              className="stroke-data-2"
            />
          </svg>
          {pointed !== null && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 border-l border-line-strong" style={{ left: `${x(pointed)}%` }}>
              <div
                className={`absolute top-0 rounded-md bg-float px-2 py-1 text-small whitespace-nowrap shadow-float ${pointed > days / 2 ? "right-2" : "left-2"}`}
              >
                <b className="font-semibold">{dayName(firstDay, pointed)}</b>
                {pointed <= end && <span className="block tabular-nums">{countAt(thisSeason, pointed)} this season</span>}
                {lastSeason.length > 0 && <span className="block text-soft tabular-nums">{countAt(lastSeason, pointed)} last season</span>}
              </div>
            </div>
          )}
        </div>
        <div aria-hidden="true" className="relative col-start-2 mt-2 h-4 text-small text-soft">
          {months.map(({ at, label: name }) => (
            <span key={at} className="absolute" style={{ left: `${x(at)}%` }}>
              {name}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
