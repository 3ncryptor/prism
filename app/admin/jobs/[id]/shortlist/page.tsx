import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JobHeader } from "@/app/admin/jobs/[id]/_components/JobHeader";
import { resultsUrl } from "@/app/admin/jobs/[id]/results/_components/resultsUrl";
import { ShortlistTable } from "@/app/admin/jobs/[id]/shortlist/_components/ShortlistTable";
import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { getJob, JobNotFoundError } from "@/lib/services/jobService";
import { getShortlist } from "@/lib/services/shortlistService";

export const metadata: Metadata = { title: "Shortlist" };

async function load(id: string) {
  try {
    return await getJob(id);
  } catch (error) {
    if (error instanceof JobNotFoundError) notFound();
    throw error;
  }
}

/** O5 before the list is sent. Spec: buildPlan.md section 8. */
export default async function ShortlistPage({ params }: PageProps<"/admin/jobs/[id]/shortlist">) {
  await requireRole("ADMIN");
  const { job, company } = await load((await params).id);
  const { rows, strong } = await getShortlist(job.id);

  return (
    <>
      <JobHeader job={job} company={company} tab="shortlist" status="Not sent yet" />
      {rows.length > 0 ? (
        <ShortlistTable jobId={job.id} rows={rows} />
      ) : strong > 0 ? (
        <EmptyState
          title="No one is on the shortlist yet"
          action={<ButtonLink look="main" href={resultsUrl(job.id, "STRONG")}>{`Look at Strong, ${strong}`}</ButtonLink>}
        >
          Open a student in the results and add them, or press S.
        </EmptyState>
      ) : (
        <EmptyState
          title="No one is on the shortlist yet"
          action={
            <ButtonLink look="main" href={`/admin/jobs/${job.id}/results`}>
              Open results
            </ButtonLink>
          }
        >
          You add students from the results.
        </EmptyState>
      )}
    </>
  );
}
