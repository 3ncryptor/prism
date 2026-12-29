import { MatchButton } from "@/app/admin/jobs/[id]/results/_components/MatchButton";
import { isWorking } from "@/app/admin/jobs/[id]/results/_components/runWords";
import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";
import type { ChecklistView } from "@/lib/services/jobService";
import type { RunView } from "@/lib/services/runService";

interface MatchPromptProps {
  jobId: string;
  checklist: Pick<ChecklistView, "status" | "version">;
  latest: RunView | null;
}

/** The way to a first run, or to a new one when the checklist has changed. */
export function MatchPrompt({ jobId, checklist: { status, version }, latest }: MatchPromptProps) {
  const checklistLink = `/admin/jobs/${jobId}/checklist`;
  if (!latest) {
    return status === "APPROVED" ? (
      <EmptyState
        isAnswer
        title="Not matched yet"
        action={
          <MatchButton jobId={jobId} look="main">
            Match students
          </MatchButton>
        }
      >
        Prism compares every available student&apos;s resumes with the approved criteria. You can leave while it works.
      </EmptyState>
    ) : (
      <EmptyState
        isAnswer
        title="The criteria come first"
        action={
          <ButtonLink look="main" href={checklistLink}>
            Open the criteria
          </ButtonLink>
        }
      >
        Check what Prism took from the JD and approve it. Then you can match students.
      </EmptyState>
    );
  }
  // A failed run has its own Retry, which uses the newest checklist too.
  if (isWorking(latest) || latest.stage === "FAILED" || version <= latest.checklistVersion) return null;
  return (
    <div className="mt-4 rounded-2xl bg-sunk p-6">
      {status === "APPROVED" ? (
        <>
          <p className="mb-2">The criteria changed since these results.</p>
          <MatchButton jobId={jobId}>Match students</MatchButton>
        </>
      ) : (
        <p>
          These results use version {latest.checklistVersion} of the criteria.{" "}
          <ButtonLink look="text" href={checklistLink}>
            Approve the new draft
          </ButtonLink>{" "}
          to match again.
        </p>
      )}
    </div>
  );
}
