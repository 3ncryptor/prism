import type { NavItem } from "@/components/layout/NavLinks";
import { SignOutButton } from "@/components/layout/SignOutButton";
import { TopBar } from "@/components/layout/TopBar";
import { requireRole } from "@/lib/auth/guard";
import styles from "./layout.module.css";

/** Each feature adds its screen here when the screen works. */
const LINKS: NavItem[] = [{ href: "/student", label: "My resumes" }];

export default async function StudentLayout({ children }: LayoutProps<"/student">) {
  await requireRole("STUDENT");

  return (
    <>
      <TopBar items={LINKS} end={<SignOutButton />} />
      <main id="main" className={styles.page}>
        {children}
      </main>
    </>
  );
}
