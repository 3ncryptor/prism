import { Button, ButtonLink } from "@/components/ui/Button";
import type { ChecklistView } from "@/lib/services/jobService";
import styles from "./ApproveBar.module.css";

interface ApproveBarProps {
  jobId: string;
  checklist: Pick<ChecklistView, "status" | "notCheckable" | "unfair">;
  hasMust: boolean;
  /** Something is not saved yet, and only what is saved can be approved. */
  isWaiting: boolean;
  isApproving: boolean;
  /** An approved checklist that the officer started to edit. */
  isReopened: boolean;
  onApprove: () => void;
  onReopen: (isReopened: boolean) => void;
}

const quoted = (texts: string[]) => texts.map((text) => `"${text}"`).join(", ");

/** What the JD asks for that Prism leaves out, and the one button that lets a run start. */
export function ApproveBar({ jobId, checklist, hasMust, isWaiting, isApproving, isReopened, onApprove, onReopen }: ApproveBarProps) {
  const { status, notCheckable, unfair } = checklist;

  return (
    <div className={styles.bar}>
      <div className={styles.left}>
        {notCheckable.length > 0 && (
          <p>
            <span className="muted">Can&apos;t be checked from a resume:</span> {quoted(notCheckable)}
          </p>
        )}
        {unfair.length > 0 && (
          <p>
            <span className="muted">Not used, because it isn&apos;t about the work:</span> {quoted(unfair)}
          </p>
        )}
      </div>
      <p role="status" className="visually-hidden">
        {status === "APPROVED" && "This checklist is approved."}
      </p>
      {/* The keys keep "Approve" from fading into "Edit" as if they were one button. */}
      {status === "APPROVED" ? (
        <div key="approved" className={styles.action}>
          {isReopened ? (
            <p className="muted small">
              Your first change starts a new draft. The approved version stays as it is.{" "}
              {!isWaiting && (
                <Button look="text" onClick={() => onReopen(false)}>
                  Stop editing
                </Button>
              )}
            </p>
          ) : (
            <>
              <Button onClick={() => onReopen(true)}>Edit checklist</Button>
              <ButtonLink look="main" href={`/admin/jobs/${jobId}/results`}>
                Go to results
              </ButtonLink>
            </>
          )}
        </div>
      ) : (
        <div key="draft" className={styles.action}>
          {!hasMust && <p className="muted small">Add at least one must-have to approve.</p>}
          <Button look="main" onClick={onApprove} disabled={!hasMust || isWaiting || isApproving}>
            {isApproving ? "Approving…" : "Approve checklist"}
          </Button>
        </div>
      )}
    </div>
  );
}
