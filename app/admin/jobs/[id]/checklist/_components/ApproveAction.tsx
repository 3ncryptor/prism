import { MatchButton } from "@/app/admin/jobs/[id]/results/_components/MatchButton";
import { Button, ButtonLink } from "@/components/ui/Button";

interface ApproveActionProps {
  jobId: string;
  isApproved: boolean;
  /** The matches already use these criteria. */
  isMatched: boolean;
  hasMust: boolean;
  /** Something is not saved yet, and only what is saved can be approved. */
  isWaiting: boolean;
  isApproving: boolean;
  /** Approved criteria that the officer started to edit. */
  isReopened: boolean;
  onApprove: () => void;
  onReopen: (isReopened: boolean) => void;
}

/** The one button that lets a run start, and then starts it. */
export function ApproveAction({
  jobId,
  isApproved,
  isMatched,
  hasMust,
  isWaiting,
  isApproving,
  isReopened,
  onApprove,
  onReopen,
}: ApproveActionProps) {
  // The keys keep "Approve" from fading into "Match students" as if they were one button.
  if (!isApproved) {
    return (
      <Button
        key="draft"
        look="main"
        onClick={onApprove}
        disabled={!hasMust || isWaiting || isApproving}
        title={hasMust ? undefined : "Add a must-have first"}
      >
        {isApproving ? "Approving…" : "Approve criteria"}
      </Button>
    );
  }
  if (isReopened) {
    return (
      <Button key="editing" onClick={() => onReopen(false)} disabled={isWaiting}>
        Stop editing
      </Button>
    );
  }
  return (
    <div key="approved" className="flex flex-wrap items-center gap-2">
      <Button onClick={() => onReopen(true)}>Edit criteria</Button>
      {isMatched ? (
        <ButtonLink look="main" href={`/admin/jobs/${jobId}/results`}>
          See the matches
        </ButtonLink>
      ) : (
        <MatchButton jobId={jobId} look="main" isElsewhere>
          Match students
        </MatchButton>
      )}
    </div>
  );
}
