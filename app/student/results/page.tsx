import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { sayOutcome } from "@/app/student/results/_components/outcomeWords";
import { EmptyState } from "@/components/layout/EmptyState";
import { CompanyMark } from "@/components/shared/CompanyMark";
import { Status } from "@/components/ui/Status";
import { requireRole } from "@/lib/auth/guard";
import { campusDate } from "@/lib/format/campusTime";
import { listOwnResults } from "@/lib/services/studentResultService";

export const metadata: Metadata = { title: "Results" };

/** S3. Only what the placement team has published. Spec: buildPlan.md section 8.8. */
export default async function MyResultsPage() {
  const { user } = await requireRole("STUDENT");
  const results = await listOwnResults(user.id);
  if (results.length === 0) {
    return (
      <EmptyState isPage title="Nothing published yet">
        Your resumes are checked for every open job automatically.
      </EmptyState>
    );
  }
  const onLists = results.filter(({ shortlist }) => shortlist?.isOn).length;

  return (
    <>
      <h1>{results.length === 1 ? "One result is out" : `${results.length} results are out`}</h1>
      {onLists > 0 && (
        <p className="mt-1 text-soft">
          You are on {onLists} {onLists === 1 ? "shortlist" : "shortlists"}.
        </p>
      )}
      <ul className="mt-4">
        {results.map(({ jobId, company, title, publishedAt, own, shortlist }) => {
          const { words, ...look } = sayOutcome({ own, shortlist });
          return (
            <li
              key={jobId}
              className="relative flex items-center gap-2 border-b border-line py-4 transition-colors duration-150 hover:bg-hover sm:-mx-4 sm:rounded-lg sm:px-4"
            >
              <CompanyMark name={company} />
              <div className="min-w-0 flex-1">
                <h2>
                  <Link href={`/student/results/${jobId}`} className="text-ink no-underline after:absolute after:inset-0 hover:no-underline">
                    {title}
                  </Link>
                </h2>
                <p className="text-soft">{[company, publishedAt && campusDate(publishedAt)].filter(Boolean).join(", ")}</p>
                <p className="mt-1 sm:hidden">
                  <Status {...look}>{words}</Status>
                </p>
              </div>
              <span className="max-sm:hidden">
                <Status {...look}>{words}</Status>
              </span>
              <ChevronRight aria-hidden="true" className="size-4 flex-none text-soft" />
            </li>
          );
        })}
      </ul>
    </>
  );
}
