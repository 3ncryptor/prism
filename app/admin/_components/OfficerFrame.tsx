import type { ReactNode } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import type { NavItem } from "@/components/layout/NavLinks";
import { SignOutButton } from "@/components/layout/SignOutButton";

/** Each Phase 4 feature adds its screen here when the screen works. */
const LINKS: NavItem[] = [
  { href: "/admin", label: "Today" },
  { href: "/admin/companies", label: "Companies", covers: "/admin/jobs" },
  { href: "/admin/students", label: "Students" },
  { href: "/admin/settings", label: "Settings" },
];

interface OfficerFrameProps {
  email: string;
  children: ReactNode;
}

/** Around every officer page, and the account page when an officer opens it. */
export function OfficerFrame({ email, children }: OfficerFrameProps) {
  return (
    <AppShell
      items={LINKS}
      footer={
        <>
          <p>
            <Link href="/account">{email}</Link>
          </p>
          <SignOutButton />
        </>
      }
    >
      {children}
    </AppShell>
  );
}
