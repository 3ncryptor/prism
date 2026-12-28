"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Brand } from "@/components/layout/Brand";
import { NavLinks, type NavItem } from "@/components/layout/NavLinks";
import { Button } from "@/components/ui/Button";
import styles from "./Sidebar.module.css";

interface SidebarProps {
  items: NavItem[];
  /** Sits at the bottom: who is signed in, and signing out. */
  footer: ReactNode;
}

/** Always open on a computer. On a phone it is a bar with a Menu button. */
export function Sidebar({ items, footer }: SidebarProps) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  // Remembering the page it was opened on closes the menu as soon as the page changes.
  const isOpen = openOn === pathname;

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenOn(null);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [isOpen]);

  return (
    <header className={styles.sidebar}>
      <div className={styles.bar}>
        <Brand />
        <div className={styles.toggle}>
          <Button aria-expanded={isOpen} aria-controls="sidebar-menu" onClick={() => setOpenOn(isOpen ? null : pathname)}>
            Menu
          </Button>
        </div>
      </div>
      <div id="sidebar-menu" className={styles.menu} data-open={isOpen}>
        <NavLinks items={items} className={styles.links} />
        <div className={styles.footer}>{footer}</div>
      </div>
    </header>
  );
}
