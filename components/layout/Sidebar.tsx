import type { ReactNode } from "react";
import { Brand } from "@/components/layout/Brand";
import { NavLinks, type NavItem } from "@/components/layout/NavLinks";

interface SidebarProps {
  items: NavItem[];
  /** Finds any page, company or student. */
  search: ReactNode;
  /** Who is signed in. */
  account: ReactNode;
}

/** A column on a computer. On a phone it is a bar at the top, and the links sit at the bottom of the screen. */
export function Sidebar({ items, search, account }: SidebarProps) {
  return (
    <header
      className={
        "flex print:hidden frame:sticky frame:top-0 frame:h-dvh frame:flex-col frame:gap-3 frame:overflow-y-auto frame:px-2.5 frame:py-4 " +
        "max-frame:h-14 max-frame:items-center max-frame:gap-1 max-frame:px-(--space-page)"
      }
    >
      <div className="flex-1 frame:flex-none frame:px-2.5">
        <Brand />
      </div>
      {search}
      <NavLinks items={items} place="side" />
      <div className="min-w-0 frame:mt-auto">{account}</div>
    </header>
  );
}
