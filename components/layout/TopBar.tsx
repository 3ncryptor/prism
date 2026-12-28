import type { ReactNode } from "react";
import { Brand } from "@/components/layout/Brand";
import { NavLinks, type NavItem } from "@/components/layout/NavLinks";
import { SkipLink } from "@/components/layout/SkipLink";
import styles from "./TopBar.module.css";

interface TopBarProps {
  items: NavItem[];
  /** At the right end: the account, and signing out. */
  end: ReactNode;
}

/** The student's frame. Students have few pages, so links sit in one row above a narrow page. */
export function TopBar({ items, end }: TopBarProps) {
  return (
    <header className={styles.bar}>
      <SkipLink />
      <Brand />
      <NavLinks items={items} className={styles.links} />
      <div className={styles.end}>{end}</div>
    </header>
  );
}
