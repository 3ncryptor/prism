import { AppShell } from "@/components/layout/AppShell";
import type { NavItem } from "@/components/layout/NavLinks";
import { SignOutButton } from "@/components/layout/SignOutButton";
import { requireRole } from "@/lib/auth/guard";

/** Each Phase 4 feature adds its screen here when the screen works. */
const LINKS: NavItem[] = [{ href: "/admin", label: "Today" }];

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await requireRole("ADMIN");

  return (
    <AppShell
      items={LINKS}
      footer={
        <>
          <p>{session.user.email}</p>
          <SignOutButton />
        </>
      }
    >
      {children}
    </AppShell>
  );
}
