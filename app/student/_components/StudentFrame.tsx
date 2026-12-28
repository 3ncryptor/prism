import type { ReactNode } from "react";
import Link from "next/link";
import type { NavItem } from "@/components/layout/NavLinks";
import { SignOutButton } from "@/components/layout/SignOutButton";
import { TopBar } from "@/components/layout/TopBar";
import styles from "./StudentFrame.module.css";

/** Each feature adds its screen here when the screen works. */
const LINKS: NavItem[] = [
  { href: "/student", label: "My resumes", covers: "/student/resumes" },
  { href: "/student/profile", label: "My facts" },
  { href: "/student/results", label: "My results" },
];

/** Around every student page, and the account page when a student opens it. */
export function StudentFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <TopBar
        items={LINKS}
        end={
          <>
            <Link href="/account">Account</Link>
            <SignOutButton />
          </>
        }
      />
      <main id="main" className={styles.page}>
        {children}
      </main>
    </>
  );
}
