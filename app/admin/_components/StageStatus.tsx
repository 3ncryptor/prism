import { Status } from "@/components/ui/Status";
import type { DraftStage } from "@/lib/services/draftStage";

const WORKING = { READING: "Reading the JD", DRAFTING: "Drafting the checklist", CHECKING: "Checking the draft" } as const;

/** Where a job is between its JD and an approved checklist. */
export function StageStatus({ stage }: { stage: DraftStage }) {
  if (stage === "APPROVED") return <Status tone="good">Checklist approved</Status>;
  if (stage === "DRAFT") return <Status tone="warning">Ready to review</Status>;
  if (stage === "FAILED") return <Status tone="bad">Not drafted</Status>;
  return (
    <Status tone="quiet" icon="clock">
      {WORKING[stage]}
    </Status>
  );
}
