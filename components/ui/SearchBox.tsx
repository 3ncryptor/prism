"use client";

import { Search } from "lucide-react";

interface SearchBoxProps {
  /** Also drawn inside the empty box. */
  label: string;
  value: string;
  onChange: (value: string) => void;
}

/** A search field above a list. It has no label of its own, because the list beside it says what it searches. */
export function SearchBox({ label, value, onChange }: SearchBoxProps) {
  return (
    <div className="relative w-full sm:w-65">
      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-soft" />
      <input
        type="search"
        className="min-h-(--control) w-full rounded-lg border border-line-strong bg-float py-1 pr-2.5 pl-8.5 placeholder:text-soft"
        aria-label={label}
        placeholder={label}
        maxLength={100}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
