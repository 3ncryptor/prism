import { DotField } from "@/components/shared/DotField";
import { cn } from "@/lib/cn";
import type { ChecklistPreview } from "@/lib/services/checklistService";

interface ApplicantCountProps {
  preview: ChecklistPreview;
  /** The rules changed, and new numbers are on their way. */
  isOld: boolean;
}

export function ApplicantCount({ preview: { students, eligible, unknown }, isOld }: ApplicantCountProps) {
  // Someone with an unknown fact is never shut out for it.
  const canApply = eligible + unknown;
  if (students === 0) return <p className="text-soft">No student has a resume in use yet, so there is nobody to count.</p>;

  const groups = [
    { key: "in", size: canApply, color: "var(--data-2)", label: <Label color="var(--data-2)">Can apply</Label> },
    { key: "out", size: students - canApply, color: "var(--data-none)", label: <Label color="var(--data-none)">Shut out</Label> },
  ];
  return (
    <div className="mb-4">
      <p role="status" className="mt-2">
        <strong className="mr-1 text-figure leading-9 font-semibold tracking-tight tabular-nums">{canApply}</strong> of {students} with a resume can
        apply
      </p>
      {/* Only the dots fade, because fainter text would be hard to read. */}
      <div aria-hidden="true" className={cn("mt-2 transition-opacity duration-150 [&_svg]:transition-opacity", isOld && "[&_svg]:opacity-60")}>
        <DotField groups={groups} isSmall />
      </div>
      {unknown > 0 && (
        <p className="mt-4">
          Unknown facts: {unknown} {unknown === 1 ? "student is" : "students are"} kept, and marked for a look.
        </p>
      )}
    </div>
  );
}

function Label({ color, children }: { color: string; children: string }) {
  return (
    <span className="flex items-center gap-2 text-small text-soft">
      <i className="size-2 flex-none rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}
