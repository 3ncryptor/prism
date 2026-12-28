import type { ReactNode } from "react";

export type IconName = "tick" | "half" | "empty" | "warning" | "cross" | "clock";

const SHAPES: Record<IconName, ReactNode> = {
  tick: <path d="M2 6.5 4.8 9.3 10 3.2" strokeWidth="1.8" />,
  half: (
    <>
      <circle cx="6" cy="6" r="4.6" strokeWidth="1.5" />
      <path d="M6 1.4a4.6 4.6 0 0 1 0 9.2z" fill="currentColor" stroke="none" />
    </>
  ),
  empty: <circle cx="6" cy="6" r="4.6" strokeWidth="1.5" />,
  warning: <path d="M6 1.2 11.3 10.8H.7zM6 4.6v3M6 8.6v1" strokeWidth="1.4" strokeLinejoin="round" />,
  cross: <path d="m2.5 2.5 7 7m0-7-7 7" strokeWidth="1.8" />,
  clock: (
    <>
      <circle cx="6" cy="6" r="4.8" strokeWidth="1.4" />
      <path d="M6 3.2V6l2 1.3" strokeWidth="1.4" />
    </>
  ),
};

/** Always shown beside a word, so screen readers skip it. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" aria-hidden="true">
      {SHAPES[name]}
    </svg>
  );
}
