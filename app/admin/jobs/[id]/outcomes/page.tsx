import type { Metadata } from "next";
import { JobHeader } from "@/app/admin/jobs/[id]/_components/JobHeader";
import { loadJob } from "@/app/admin/jobs/[id]/_components/loadJob";
import { OutcomesView } from "@/app/admin/jobs/[id]/outcomes/_components/OutcomesView";
import { PasteReply } from "@/app/admin/jobs/[id]/outcomes/_components/PasteReply";
import { EmptyState } from "@/components/layout/EmptyState";
import { Headline } from "@/components/layout/Headline";
import { ButtonLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { campusDay } from "@/lib/format/campusTime";
import { timeAgo } from "@/lib/format/timeAgo";
import { getOutcomes } from "@/lib/services/outcomeService";

export const metadata: Metadata = { title: "Outcomes" };

/** O5 after the list is sent: what the company answered. `?paste=` opens the form. Spec: buildPlan.md section 8. */
export default async function OutcomesPage({ params, searchParams }: PageProps<"/admin/jobs/[id]/outcomes">) {
  await requireRole("ADMIN");
  const { job, company } = await loadJob((await params).id);
  const { rows, stages, sentAt } = await getOutcomes(job.id);
  const isPasting = (await searchParams).paste !== undefined;
  const path = `/admin/jobs/${job.id}/outcomes`;
  const now = new Date();

  if (!sentAt) {
    return (
      <>
        <JobHeader job={job} company={company} step="outcomes" />
        <EmptyState
          isAnswer
          title={`${company.name} does not have the list yet`}
          action={
            <ButtonLink look="main" href={`/admin/jobs/${job.id}/share`}>
              Share the list
            </ButtonLink>
          }
        >
          What the company answers is recorded here, once the list is sent.
        </EmptyState>
      </>
    );
  }

  const sent = rows.filter(({ stage }) => stage !== null);
  const placed = sent.filter(({ stage }) => stage === "ACCEPTED").length;
  return (
    <>
      <JobHeader
        job={job}
        company={company}
        step="outcomes"
        status={`Sent ${timeAgo(sentAt, now)}`}
        action={
          !isPasting && (
            <ButtonLink look="main" href={`${path}?paste=`}>
              Paste a reply
            </ButtonLink>
          )
        }
      />
      {isPasting && <PasteReply jobId={job.id} today={campusDay(now)} />}
      <div className="mt-8">
        <Headline summary="Accepting an offer marks a student as placed everywhere in Prism.">
          {placed} of {sent.length} {sent.length === 1 ? "is" : "are"} placed at {company.name}
        </Headline>
      </div>
      <OutcomesView jobId={job.id} rows={sent} stages={stages} />
    </>
  );
}
