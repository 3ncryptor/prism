import type { ReactNode } from "react";
import Link from "next/link";
import styles from "./Tabs.module.css";

interface TabsProps {
  /** Said by screen readers, such as "Settings". */
  label: string;
  tabs: { href: string; label: ReactNode }[];
  /** The address of the open tab. */
  current: string;
}

/** Pages that belong together, under one title. */
export function Tabs({ label, tabs, current }: TabsProps) {
  return (
    <nav aria-label={label} className={styles.tabs}>
      {tabs.map((tab) => (
        <Link key={tab.href} href={tab.href} aria-current={tab.href === current ? "page" : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
