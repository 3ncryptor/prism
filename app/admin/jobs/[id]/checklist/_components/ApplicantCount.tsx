import { ApplicantDots } from "@/app/admin/jobs/[id]/checklist/_components/ApplicantDots";
import type { ChecklistPreview } from "@/lib/services/checklistService";
import styles from "./ApplicantCount.module.css";

interface ApplicantCountProps {
  preview: ChecklistPreview;
  /** The rules changed, and new numbers are on their way. */
  isOld: boolean;
}

export function ApplicantCount({ preview: { students, eligible, unknown }, isOld }: ApplicantCountProps) {
  // Someone with an unknown fact is never shut out for it.
  const canApply = eligible + unknown;
  if (students === 0) return <p className="muted">No student has a resume in use yet, so there is nobody to count.</p>;

  return (
    <div className={isOld ? styles.old : undefined}>
      <p role="status" className={styles.figure}>
        <strong>{canApply}</strong> of {students} with a resume can apply
      </p>
      <ApplicantDots filled={canApply} total={students} />
      {unknown > 0 && (
        <p>
          Unknown facts: {unknown} {unknown === 1 ? "student is" : "students are"} kept, and marked for a look.
        </p>
      )}
    </div>
  );
}
