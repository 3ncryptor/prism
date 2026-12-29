import { Status } from "@/components/ui/Status";
import { PLACEMENT_NAMES } from "@/lib/results/words";
import type { PlacementStatus } from "@/lib/schemas/placement";

const TONE = { PLACED: "good", IN_PROCESS: "warning", NOT_PLACED: "quiet" } as const;

export function PlacementChip({ status }: { status: PlacementStatus }) {
  return <Status tone={TONE[status]}>{PLACEMENT_NAMES[status]}</Status>;
}
