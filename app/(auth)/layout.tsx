import type { ReactNode } from "react";
import { MatchedStudents } from "@/app/_components/MatchedStudents";
import { Brand } from "@/components/layout/Brand";

/** One narrow column with one thing to do. A wide screen also shows what Prism does. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-panel frame:grid-cols-[minmax(400px,1fr)_1.2fr]">
      <main id="main" className="mx-auto w-full max-w-[360px] px-4 pt-16 pb-20 frame:self-center frame:px-0">
        <Brand />
        <div className="mt-8 [&_h1:focus]:outline-none [&>p]:mt-4 [&>h1+p]:mt-1">{children}</div>
      </main>
      <aside aria-label="What Prism does" className="m-2 content-center rounded-2xl bg-sunk p-8 max-frame:hidden">
        <div className="mx-auto max-w-[640px]">
          <MatchedStudents />
          <p className="mt-6 max-w-[48ch] text-soft">
            One dot is one student. Here are 500 made-up ones for one job, sorted by what their resumes show.
          </p>
        </div>
      </aside>
    </div>
  );
}
