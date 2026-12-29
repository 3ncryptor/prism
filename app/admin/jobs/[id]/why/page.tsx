import type { Metadata } from "next";
import { JobHeader } from "@/app/admin/jobs/[id]/_components/JobHeader";
import { loadJob } from "@/app/admin/jobs/[id]/_components/loadJob";
import { Changes } from "@/app/admin/jobs/[id]/why/_components/Changes";
import { LossList } from "@/app/admin/jobs/[id]/why/_components/LossList";
import { RequirementTable } from "@/app/admin/jobs/[id]/why/_components/RequirementTable";
import { headline } from "@/app/admin/jobs/[id]/why/_components/whyWords";
import { EmptyState } from "@/components/layout/EmptyState";
import { Headline } from "@/components/layout/Headline";
import { ButtonLink } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Status } from "@/components/ui/Status";
import { requireRole } from "@/lib/auth/guard";
import { timeAgo } from "@/lib/format/timeAgo";
import { ApiError } from "@/lib/http/errors";
import { getWhy, type WhyView } from "@/lib/services/whyService";

export const metadata: Metadata = { title: "Why these numbers" };

/** O11: where the students of this job were lost, and what would change it. Spec: buildPlan.md section 8.5. */
export default async function WhyPage({ params }: PageProps<"/admin/jobs/[id]/why">) {
  const { user } = await requireRole("ADMIN");
  const { job, company } = await loadJob((await params).id);
  const why = await loadWhy(job.id, user.id);
  if (!why) {
    return (
      <>
        <JobHeader job={job} company={company} />
        <EmptyState
          isAnswer
          title="There is nothing to explain yet"
          action={
            <ButtonLink look="main" href={`/admin/jobs/${job.id}/results`}>
              Open Matches
            </ButtonLink>
          }
        >
          Match the students first. Then this page shows where they were lost.
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <JobHeader job={job} company={company} status={why.finishedAt && `From the match ${timeAgo(why.finishedAt, new Date())}`} />
      <div className="mt-8">
        <Headline>{headline(why)}</Headline>
      </div>
      {why.isOutdated && (
        <p className="mt-2">
          <Status tone="warning">The criteria changed after this match, so these numbers are from the old ones.</Status>
        </p>
      )}
      <LossList why={why} />
      <h2 className="mt-10">What would change it</h2>
      <Changes jobId={job.id} why={why} />
      <h2 className="mt-10">What the resumes show</h2>
      <p className="text-soft">Of the {why.eligible} who may apply, for each requirement.</p>
      <RequirementTable requirements={why.requirements} />
      <h2 className="mt-10">A note for {company.name}</h2>
      <p className="text-soft">Numbers only. No student is named.</p>
      <blockquote className="mt-4 mb-2 max-w-160 rounded-xl bg-sunk px-4 py-4">
        {why.note.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </blockquote>
      <CopyButton text={why.note.join("\n")} label="Copy the note" />
    </>
  );
}

/** Null when no match has finished. */
async function loadWhy(jobId: string, officerId: string): Promise<WhyView | null> {
  try {
    return await getWhy(jobId, officerId);
  } catch (error) {
    if (error instanceof ApiError && error.code === "CONFLICT") return null;
    throw error;
  }
}
