import type { ReactNode } from "react";
import { CommandMenu } from "@/app/admin/_components/CommandMenu";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { AppShell } from "@/components/layout/AppShell";
import type { NavItem } from "@/components/layout/NavLinks";

/** Each Phase 4 feature adds its screen here when the screen works. */
const LINKS: NavItem[] = [
  { href: "/admin", label: "Today", icon: "today" },
  { href: "/admin/companies", label: "Companies", icon: "companies", covers: "/admin/jobs" },
  { href: "/admin/students", label: "Students", icon: "students" },
  { href: "/admin/insights", label: "Dashboard", icon: "dashboard" },
  { href: "/admin/quality", label: "Quality", icon: "quality" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
];

interface OfficerFrameProps {
  email: string;
  children: ReactNode;
}

/** Around every page of the placement team, and the account page when one of them opens it. */
export function OfficerFrame({ email, children }: OfficerFrameProps) {
  return (
    <AppShell items={LINKS} search={<CommandMenu pages={LINKS} />} account={<AccountMenu email={email} />}>
      {children}
    </AppShell>
  );
}
