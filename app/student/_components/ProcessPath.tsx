import { cn } from "@/lib/cn";
import { campusDate } from "@/lib/format/campusTime";
import type { Stage } from "@/lib/schemas/shortlist";
import type { Progress } from "@/lib/services/studentResultService";

const STEPS: Record<Stage, string> = { SENT: "Shortlisted", INTERVIEWED: "Interviewed", OFFER: "Offer", ACCEPTED: "Accepted" };

/** From the list to the offer. The next step says who it waits for. */
export function ProcessPath({ progress: { steps, isOver } }: { progress: Progress }) {
  const next = isOver ? -1 : steps.findIndex(({ on }) => on === null);
  return (
    <ol className="mt-4 grid grid-cols-4 gap-2">
      {steps.map(({ stage, on }, index) => (
        <li key={stage} className="min-w-0">
          <span aria-hidden="true" className={cn("block h-1 rounded-full", on ? "bg-data-2" : "bg-data-none")} />
          <span className={cn("mt-2 block", on ? "font-medium" : "text-soft")}>{STEPS[stage]}</span>
          <span className="block text-small text-soft">{on ? campusDate(on).replace(/ \d{4}$/, "") : index === next ? "Next" : ""}</span>
        </li>
      ))}
    </ol>
  );
}
