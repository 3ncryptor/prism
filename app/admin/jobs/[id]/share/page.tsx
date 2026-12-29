import type { Metadata } from "next";
import { JobHeader } from "@/app/admin/jobs/[id]/_components/JobHeader";
import { loadJob } from "@/app/admin/jobs/[id]/_components/loadJob";
import { CompanyGetsIt } from "@/app/admin/jobs/[id]/share/_components/CompanyGetsIt";
import { StudentsGetIt } from "@/app/admin/jobs/[id]/share/_components/StudentsGetIt";
import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { timeAgo } from "@/lib/format/timeAgo";
import { getAnnouncement } from "@/lib/services/announcementService";
import { getOutcomes } from "@/lib/services/outcomeService";
import { getJobResults } from "@/lib/services/resultService";

export const metadata: Metadata = { title: "Share" };

/** Who hears about the list: the company and the students. Spec: buildPlan.md D122. */
export default async function SharePage({ params }: PageProps<"/admin/jobs/[id]/share">) {
  await requireRole("ADMIN");
  const { job, company } = await loadJob((await params).id);
  const [{ rows, sentAt }, { shown, isEarlierPublished }] = await Promise.all([getOutcomes(job.id), getJobResults(job.id)]);
  const run = shown?.stage === "DONE" ? shown : null;
  const told = run && (await getAnnouncement(run.id));
  const students = rows.map(({ studentId: id, name, stage, warning }) => ({ id, name, isSent: stage !== null, hasWarning: warning !== null }));
  const isAllSent = students.length > 0 && students.every(({ isSent }) => isSent);

  return (
    <>
      <JobHeader job={job} company={company} step="share" />
      <div className="mt-8 grid items-start gap-x-16 gap-y-10 frame:grid-cols-2">
        {students.length > 0 ? (
          <CompanyGetsIt jobId={job.id} company={company.name} students={students} sent={sentAt && timeAgo(sentAt, new Date())} />
        ) : (
          <div className="-mt-8">
            <EmptyState
              title="No one is on the list yet"
              action={
                <ButtonLink look="main" href={`/admin/jobs/${job.id}/results`}>
                  Open the matches
                </ButtonLink>
              }
            >
              Pick students from the matches first.
            </EmptyState>
          </div>
        )}
        <StudentsGetIt
          key={run?.id}
          company={company.name}
          run={run}
          told={told}
          listed={students.length}
          isEarlierPublished={isEarlierPublished}
          isMain={isAllSent}
        />
      </div>
    </>
  );
}
