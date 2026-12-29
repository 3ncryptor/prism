import type { ReactNode } from "react";
import { AccountMenu } from "@/components/layout/AccountMenu";
import type { NavItem } from "@/components/layout/NavLinks";
import { TopBar } from "@/components/layout/TopBar";

/** Each feature adds its screen here when the screen works. */
const LINKS: NavItem[] = [
  { href: "/student", label: "My resumes", icon: "resumes", covers: "/student/resumes" },
  { href: "/student/profile", label: "My facts", icon: "facts" },
  { href: "/student/results", label: "My results", icon: "results" },
];

/** Around every student page, and the account page when a student opens it. */
export function StudentFrame({ email, children }: { email: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-panel">
      <TopBar items={LINKS} account={<AccountMenu email={email} />} />
      <main id="main" className="mx-auto max-w-[680px] px-(--space-page) pt-7 pb-[calc(var(--tabbar)+80px)]">
        {children}
      </main>
    </div>
  );
}
