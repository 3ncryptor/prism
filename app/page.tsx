import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { CutoffExample } from "@/app/_components/CutoffExample";
import { MatchedStudents } from "@/app/_components/MatchedStudents";
import { ProofExample } from "@/app/_components/ProofExample";
import { Brand } from "@/components/layout/Brand";
import { ButtonLink } from "@/components/ui/Button";
import { getSession } from "@/lib/auth/session";

/** The product itself in place of feature cards. Every number is made up, and the page says so. */
export default async function LandingPage() {
  const session = await getSession();
  if (session?.user.role === "STUDENT") redirect("/student");
  if (session?.user.role === "ADMIN") redirect("/admin");

  return (
    <div className="min-h-dvh bg-panel">
      <header className="sticky top-0 z-10 bg-(--glass) backdrop-blur-xl [@media(prefers-reduced-transparency:reduce)]:bg-panel">
        <div className="mx-auto flex h-16 max-w-[1056px] items-center justify-between px-(--space-page)">
          <Brand />
          <ButtonLink href="/sign-in">Sign in</ButtonLink>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[1056px] px-(--space-page) pb-24">
        <section className="pt-10 sm:pt-20">
          <h1 className="max-w-[18ch] text-figure tracking-tight sm:text-display">Every student checked against every job.</h1>
          <p className="mt-4 max-w-[56ch] text-medium text-soft">
            Prism reads a job description, compares it with every resume in your college, and shows the line that proves each match.
          </p>
          <ButtonLink href="/sign-up" look="main" className="mt-6 min-h-12 px-6">
            Create a student account
          </ButtonLink>
          <figure className="mt-12 rounded-2xl bg-sunk p-4 sm:p-8">
            <MatchedStudents />
            <figcaption className="mt-6 text-small text-soft">One dot is one student. An example with 500 made-up students and one job.</figcaption>
          </figure>
        </section>

        <Part title="A match you can explain to the student who asks why">
          <ProofExample />
        </Part>
        <Part title="See what a cutoff costs before you agree to it">
          <CutoffExample />
        </Part>
        <Part title="Students see where they stand, and what to fix">
          <p className="max-w-[56ch] text-medium text-soft">
            No score and no position. Only what their resume shows, what it leaves out, and which lines to write better.
          </p>
        </Part>
      </main>
      <footer className="border-t border-line">
        <p className="mx-auto max-w-[1056px] px-(--space-page) py-6 text-soft">
          Prism is open source. <a href="https://github.com/3ncryptor/prism">Read the code on GitHub</a>
        </p>
      </footer>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-16 sm:mt-24">
      <h2 className="max-w-[28ch] text-large tracking-tight">{title}</h2>
      <div className="mt-6">{children}</div>
    </section>
  );
}
