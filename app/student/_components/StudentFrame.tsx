import type { ReactNode } from "react";
import { AccountMenu } from "@/components/layout/AccountMenu";
import type { NavItem } from "@/components/layout/NavLinks";
import { TopBar } from "@/components/layout/TopBar";
import { NewsBell } from "@/components/student/NewsBell";
import { listNews } from "@/lib/services/newsService";

const LINKS: NavItem[] = [
  { href: "/student", label: "Home", icon: "today" },
  { href: "/student/results", label: "Results", icon: "results" },
  { href: "/student/resumes", label: "Resumes", icon: "resumes" },
  { href: "/student/profile", label: "Facts", icon: "facts" },
];

interface StudentFrameProps {
  user: { id: string; email?: string | null };
  children: ReactNode;
}

/** Around every student page, and the account page when a student opens it. A page with something beside it says `data-wide`. */
export async function StudentFrame({ user, children }: StudentFrameProps) {
  return (
    <div className="min-h-dvh bg-panel">
      <TopBar items={LINKS}>
        <NewsBell news={await listNews(user.id)} />
        <AccountMenu email={user.email ?? "Account"} />
      </TopBar>
      <main id="main" className="mx-auto max-w-[680px] px-(--space-page) pt-8 pb-[calc(var(--tabbar)+80px)] has-[[data-wide]]:max-w-[1080px]">
        {children}
      </main>
    </div>
  );
}
