import type { ReactNode } from "react";
import type { NavItem } from "@/components/layout/NavLinks";
import { Sidebar } from "@/components/layout/Sidebar";
import { SkipLink } from "@/components/layout/SkipLink";
import styles from "./AppShell.module.css";

interface AppShellProps {
  items: NavItem[];
  footer: ReactNode;
  children: ReactNode;
}

/** The officer's frame: links on the left, one wide page. */
export function AppShell({ items, footer, children }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <SkipLink />
      <Sidebar items={items} footer={footer} />
      <main id="main" className={styles.main}>
        {children}
      </main>
    </div>
  );
}
