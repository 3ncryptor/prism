"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** For a form that is replaced by its answer: moves the focus there, so a screen reader reads the new page. */
export function FocusHeading({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <h1 ref={heading} tabIndex={-1}>
      {children}
    </h1>
  );
}
