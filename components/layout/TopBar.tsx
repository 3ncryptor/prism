import type { ReactNode } from "react";
import { Brand } from "@/components/layout/Brand";
import { NavLinks, type NavItem } from "@/components/layout/NavLinks";
import { SkipLink } from "@/components/layout/SkipLink";

interface TopBarProps {
  items: NavItem[];
  account: ReactNode;
}

/** The student's frame. Students have few pages, so links sit in one row above a narrow page. */
export function TopBar({ items, account }: TopBarProps) {
  return (
    <header className="mx-auto flex h-15 max-w-[1080px] items-center gap-6 px-(--space-page) print:hidden">
      <SkipLink />
      <Brand />
      <NavLinks items={items} place="top" />
      <div className="ml-auto min-w-0">{account}</div>
    </header>
  );
}
