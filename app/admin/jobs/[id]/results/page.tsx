import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { JobHeader } from "@/app/admin/jobs/[id]/_components/JobHeader";
import { MatchButton } from "@/app/admin/jobs/[id]/results/_components/MatchButton";
import { MatchPrompt } from "@/app/admin/jobs/[id]/results/_components/MatchPrompt";
import { ResultsView } from "@/app/admin/jobs/[id]/results/_components/ResultsView";
import { resultsUrl } from "@/app/admin/jobs/[id]/results/_components/resultsUrl";
import { RunProgress } from "@/app/admin/jobs/[id]/results/_components/RunProgress";
import { isWorking } from "@/app/admin/jobs/[id]/results/_components/runWords";
import { requireRole } from "@/lib/auth/guard";
import { timeAgo } from "@/lib/format/timeAgo";
import { GROUPS } from "@/lib/schemas/run";
import { getJob, JobNotFoundError } from "@/lib/services/jobService";
import { getJobResults, type JobResults } from "@/lib/services/resultService";

export const metadata: Metadata = { title: "Results" };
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

/** O4. Spec: buildPlan.md section 8. */
export default async function ResultsPage({ params, searchParams }: PageProps<"/admin/jobs/[id]/results">) {
  await requireRole("ADMIN");
  const { job, company, checklist } = await load((await params).id);
  const asked = (await searchParams).group;
  const wanted = GROUPS.find((group) => group === asked);
  const results = await getJobResults(job.id, wanted);
  const { latest, shown, counts } = results;
  const now = new Date();
  const hasResults = Object.keys(counts).length > 0;
  // The address names the group, so the page stays on it when a better group gets its first student.
  if (hasResults && !wanted) redirect(resultsUrl(job.id, results.group));
  // The newest results already fit the newest checklist, so matching again is only for new resumes.
  const canMatchAgain = latest?.stage === "DONE" && checklist.version === latest.checklistVersion;

  return (
    <>
      <JobHeader
        job={job}
        company={company}
        tab="results"
        status={
          <>
            {summarise(results, now)} {canMatchAgain && <MatchButton jobId={job.id} look="text">Match again</MatchButton>}
          </>
        }
      />
      {latest && <RunProgress run={latest} isEarlierShown={hasResults && shown?.id !== latest.id} now={now} />}
      <MatchPrompt jobId={job.id} checklist={checklist} latest={latest} />
      {shown && hasResults && (
        // A new group is a new list. New results of the same group wait for "Refresh".
        <ResultsView key={wanted} jobId={job.id} results={{ ...results, shown }} />
      )}
      {latest?.stage === "DONE" && !hasResults && <p>No available student has a resume in use, so there was no one to match.</p>}
    </>
  );
}

function summarise({ latest, shown }: JobResults, now: Date): string {
  if (!latest) return "Not matched yet";
  if (isWorking(latest)) return "Matching students";
  if (!shown) return "No results";
  return `${shown.students ?? 0} matched ${timeAgo(shown.finishedAt ?? shown.createdAt, now)}.`;
}
