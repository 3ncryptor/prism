import type { Metadata } from "next";
import { JobHeader } from "@/app/admin/jobs/[id]/_components/JobHeader";
import { loadJob } from "@/app/admin/jobs/[id]/_components/loadJob";
import { resultsUrl } from "@/app/admin/jobs/[id]/results/_components/resultsUrl";
import { ShortlistTable } from "@/app/admin/jobs/[id]/shortlist/_components/ShortlistTable";
import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { getShortlist } from "@/lib/services/shortlistService";

export const metadata: Metadata = { title: "Shortlist" };

/** O5 before the list is sent. Spec: buildPlan.md section 8. */
export default async function ShortlistPage({ params }: PageProps<"/admin/jobs/[id]/shortlist">) {
  await requireRole("ADMIN");
  const { job, company } = await loadJob((await params).id);
  const { rows, strong } = await getShortlist(job.id);

  return (
    <>
      <JobHeader
        job={job}
        company={company}
        step="shortlist"
        status={job.steps.shortlist ? "Sent" : "Not sent yet"}
        action={
          rows.length > 0 && (
            <ButtonLink look="main" href={`/admin/jobs/${job.id}/share`}>
              Share the list
            </ButtonLink>
          )
        }
      />
      {rows.length > 0 ? (
        <ShortlistTable jobId={job.id} rows={rows} />
      ) : strong > 0 ? (
        <EmptyState
          isAnswer
          title="No one is on the shortlist yet"
          action={<ButtonLink look="main" href={resultsUrl(job.id, "STRONG")}>{`Look at Strong, ${strong}`}</ButtonLink>}
        >
          Open a student in the matches and add them, or press S.
        </EmptyState>
      ) : (
        <EmptyState
          isAnswer
          title="No one is on the shortlist yet"
          action={
            <ButtonLink look="main" href={`/admin/jobs/${job.id}/results`}>
              Open the matches
            </ButtonLink>
          }
        >
          You add students from the matches.
        </EmptyState>
      )}
    </>
  );
}
