import type { ReactNode } from "react";
import type { NavItem } from "@/components/layout/NavLinks";
import { Sidebar } from "@/components/layout/Sidebar";
import { SkipLink } from "@/components/layout/SkipLink";

interface AppShellProps {
  items: NavItem[];
  search: ReactNode;
  account: ReactNode;
  children: ReactNode;
}

/** The placement team's frame: links on the left, and one page as a sheet on the ground. */
export function AppShell({ items, search, account, children }: AppShellProps) {
  return (
    <div className="wash min-h-dvh print:block print:bg-none frame:grid frame:grid-cols-[var(--sidebar)_minmax(0,1fr)]">
      <SkipLink />
      <Sidebar items={items} search={search} account={account} />
      <main
        id="main"
        className={
          "min-w-0 bg-panel px-(--space-page) pt-6 pb-24 max-frame:min-h-[calc(100dvh-56px)] max-frame:rounded-t-2xl " +
          "max-frame:pb-[calc(var(--tabbar)+32px)] max-frame:shadow-low frame:my-2 frame:mr-2 frame:rounded-2xl frame:shadow-low " +
          "print:m-0 print:p-0 print:shadow-none"
        }
      >
        <div className="mx-auto max-w-[1240px]">{children}</div>
      </main>
    </div>
  );
}
