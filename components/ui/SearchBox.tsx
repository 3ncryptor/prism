"use client";

import styles from "./SearchBox.module.css";

interface SearchBoxProps {
  /** Also drawn inside the empty box. */
  label: string;
  value: string;
  onChange: (value: string) => void;
}

/** A search field above a list. It has no label of its own, because the list beside it says what it searches. */
export function SearchBox({ label, value, onChange }: SearchBoxProps) {
  return (
    <input
      type="search"
      className={styles.search}
      aria-label={label}
      placeholder={label}
      maxLength={100}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
