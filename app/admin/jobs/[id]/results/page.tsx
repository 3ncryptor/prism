import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { JobHeader } from "@/app/admin/jobs/[id]/_components/JobHeader";
import { loadJob } from "@/app/admin/jobs/[id]/_components/loadJob";
import { MatchButton } from "@/app/admin/jobs/[id]/results/_components/MatchButton";
import { MatchPrompt } from "@/app/admin/jobs/[id]/results/_components/MatchPrompt";
import { ResultsView } from "@/app/admin/jobs/[id]/results/_components/ResultsView";
import { resultsUrl } from "@/app/admin/jobs/[id]/results/_components/resultsUrl";
import { RunProgress } from "@/app/admin/jobs/[id]/results/_components/RunProgress";
import { isWorking } from "@/app/admin/jobs/[id]/results/_components/runWords";
import { ButtonLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { timeAgo } from "@/lib/format/timeAgo";
import { GROUPS } from "@/lib/schemas/run";
import { getJobResults, type JobResults } from "@/lib/services/resultService";

export const metadata: Metadata = { title: "Matches" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

/** O4. Spec: buildPlan.md section 8. */
export default async function ResultsPage({ params, searchParams }: PageProps<"/admin/jobs/[id]/results">) {
  await requireRole("ADMIN");
  const { job, company, checklist } = await loadJob((await params).id);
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
        step="matches"
        status={
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <span>{summarise(results, now)}</span>
            {hasResults && <Link href={`/admin/jobs/${job.id}/why`}>Why these numbers</Link>}
            {canMatchAgain && (
              <MatchButton jobId={job.id} look="text">
                Match again
              </MatchButton>
            )}
          </span>
        }
        action={job.shortlisted > 0 && <ButtonLink href={`/admin/jobs/${job.id}/shortlist`}>Check the shortlist</ButtonLink>}
      />
      {latest && <RunProgress run={latest} isEarlierShown={hasResults && shown?.id !== latest.id} />}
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
  if (isWorking(latest)) return ""; // The page itself says it, with the step.
  if (!shown) return "No results";
  return `${shown.students ?? 0} matched ${timeAgo(shown.finishedAt ?? shown.createdAt, now)}.`;
}
