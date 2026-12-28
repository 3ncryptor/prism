import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RetryDraft } from "@/app/admin/_components/RetryDraft";
import { StageStatus } from "@/app/admin/_components/StageStatus";
import { JobHeader } from "@/app/admin/jobs/[id]/_components/JobHeader";
import { ChecklistEditor } from "@/app/admin/jobs/[id]/checklist/_components/ChecklistEditor";
import { RefreshWhileReading } from "@/components/shared/RefreshWhileReading";
import { Message } from "@/components/ui/Status";
import { FormActions } from "@/components/ui/FormActions";
import { requireRole } from "@/lib/auth/guard";
import { isWorking } from "@/lib/services/draftStage";
import { getJob, JobNotFoundError } from "@/lib/services/jobService";
import { getSkills } from "@/lib/services/skillService";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Checklist" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

async function load(id: string) {
  try {
    return await getJob(id);
  } catch (error) {
    if (error instanceof JobNotFoundError) notFound();
    throw error;
  }
}

/** O3. Spec: buildPlan.md section 8. */
export default async function ChecklistPage({ params }: PageProps<"/admin/jobs/[id]/checklist">) {
  await requireRole("ADMIN");
  const { job, company, checklist } = await load((await params).id);

  if (isWorking(job.stage)) {
    return (
      <>
        <JobHeader job={job} company={company} tab="checklist" status={<StageStatus stage={job.stage} />} />
        <p role="status" className={styles.wait}>
          Prism is reading the JD and drafting its checklist. It takes about half a minute, and you can leave this page.
        </p>
        <RefreshWhileReading />
      </>
    );
  }

  const skills = (await getSkills()).map(({ name, label }) => ({ name, label }));
  return (
    // The reason for a failed draft is also in its notes. Once is enough.
    <ChecklistEditor job={job} company={company} checklist={job.error ? { ...checklist, notes: [] } : checklist} skills={skills} now={new Date()}>
      {job.error && (
        <>
          <Message tone="bad">{job.error.message} You can also write the checklist yourself below.</Message>
          {job.error.canRetry && (
            <FormActions>
              <RetryDraft jobId={job.id} title={job.title} />
            </FormActions>
          )}
        </>
      )}
    </ChecklistEditor>
  );
}
