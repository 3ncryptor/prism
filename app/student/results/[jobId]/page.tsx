import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { ProcessPath } from "@/app/student/_components/ProcessPath";
import { OwnPart } from "@/app/student/results/[jobId]/_components/OwnPart";
import { Reveal } from "@/app/student/results/[jobId]/_components/Reveal";
import { CompanyMark } from "@/components/shared/CompanyMark";
import { requireRole } from "@/lib/auth/guard";
import { ApiError } from "@/lib/http/errors";
import { getOwnResult, type NamedStudent, type OneResult } from "@/lib/services/studentResultService";

export const metadata: Metadata = { title: "One result" };

async function load(jobId: string, studentId: string): Promise<OneResult> {
  try {
    return await getOwnResult(jobId, studentId);
  } catch (error) {
    if (error instanceof ApiError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

/** One published result: the answer first, then what it rests on. Spec: buildPlan.md D116 and D123. */
export default async function OneResultPage({ params }: PageProps<"/student/results/[jobId]">) {
  const { user } = await requireRole("STUDENT");
  const { company, title, own, shortlist, progress, names } = await load((await params).jobId, user.id);
  const { heading, lead } = sayAnswer({ company, own, shortlist, progress });

  return (
    <>
      <Link href="/student/results" className="mb-6 inline-flex min-h-(--control) items-center gap-1 text-soft">
        <ChevronLeft aria-hidden="true" className="size-4" /> Results
      </Link>
      <div className="flex items-center gap-2">
        <CompanyMark name={company} />
        <p className="min-w-0 text-soft">
          {title}, {company}
        </p>
      </div>
      {/* Good news may take a moment. Bad news is told at once. */}
      <Reveal listed={shortlist?.isOn ? shortlist.total : null}>
        <h1>{heading}</h1>
        {lead && <p className="mt-1 text-medium text-soft">{lead}</p>}
      </Reveal>
      {progress && <ProcessPath progress={progress} />}
      {own && <OwnPart own={own} />}
      {names && <Names names={names} />}
    </>
  );
}

function sayAnswer({ company, own, shortlist, progress }: Pick<OneResult, "company" | "own" | "shortlist" | "progress">): {
  heading: string;
  lead: string | null;
} {
  const count = shortlist && `${company} was given ${shortlist.total} ${shortlist.total === 1 ? "student" : "students"}.`;
  if (shortlist?.isOn) {
    if (progress?.isOver) return { heading: "This process is over", lead: `You were on the shortlist of ${company}.` };
    return { heading: "You're on the list", lead: `${count} The placement team tells you about the next step.` };
  }
  if (!own) return { heading: "You were not matched for this job", lead: "Prism had no resume of yours to check, or you were not available." };
  if (own.outcome === "NOT_ELIGIBLE") return { heading: "You could not apply for this one", lead: null };
  if (own.outcome === "CHECKING") return { heading: "The placement team is still checking this one", lead: null };
  if (shortlist) return { heading: "Not this one", lead: count };
  return { heading: "Your result is out", lead: null };
}

function Names({ names }: { names: NamedStudent[] }) {
  return (
    <details className="mt-10">
      <summary className="min-h-(--control) font-medium">
        {names.length === 1 ? "1 student was shortlisted" : `${names.length} students were shortlisted`}
      </summary>
      <ul className="mt-2 grid gap-x-8 sm:grid-cols-2">
        {names.map(({ name, branch }, index) => (
          <li key={index} className="flex justify-between gap-4 border-b border-line py-2">
            <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
            <span className="text-soft">{branch}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
