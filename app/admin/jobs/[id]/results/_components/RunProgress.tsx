import { Check, LoaderCircle } from "lucide-react";
import { MatchButton } from "@/app/admin/jobs/[id]/results/_components/MatchButton";
import { isWorking, progressWords } from "@/app/admin/jobs/[id]/results/_components/runWords";
import { RefreshWhileReading } from "@/components/shared/RefreshWhileReading";
import { cn } from "@/lib/cn";
import { FormActions } from "@/components/ui/FormActions";
import { Message } from "@/components/ui/Status";
import type { RunView } from "@/lib/services/runService";

/** A run takes a few seconds. */
const REFRESH_MS = 2_000;
const GIVE_UP_MS = 10 * 60_000;

/** In this order. */
const STAGES = ["STARTING", "RANKING"] as const;

interface RunProgressProps {
  run: RunView;
  /** The list below belongs to an earlier run. */
  isEarlierShown: boolean;
}

/** What the newest run is doing, or why it failed. Nothing once it is done. */
export function RunProgress({ run, isEarlierShown }: RunProgressProps) {
  const earlier = isEarlierShown && " The results below are from the run before it.";
  if (run.stage === "FAILED") {
    return (
      <>
        <Message tone="bad">
          The last run failed. {run.error}
          {earlier}
        </Message>
        <FormActions>
          <MatchButton jobId={run.jobId}>Retry</MatchButton>
        </FormActions>
      </>
    );
  }
  if (!isWorking(run)) return null;

  const at = STAGES.findIndex((stage) => stage === run.stage);
  return (
    <section aria-labelledby="matching" className={isEarlierShown ? "mt-5 rounded-2xl bg-sunk p-5" : "mt-14 max-w-120"}>
      <h2 id="matching" className={cn(!isEarlierShown && "text-large tracking-tight")}>
        Matching students
      </h2>
      <p role="status" className="visually-hidden">
        {progressWords(run)}
      </p>
      <ol className="mt-4 grid gap-3">
        {STAGES.map((stage, index) => (
          <li key={stage} className={cn("flex items-center gap-3", index > at && "text-soft")}>
            <i
              aria-hidden="true"
              className={cn(
                "grid size-5 flex-none place-items-center rounded-full",
                index < at ? "bg-good-soft text-good" : index === at ? "bg-selected text-accent" : "bg-press",
              )}
            >
              {index < at ? <Check className="size-3" strokeWidth={3} /> : index === at && <LoaderCircle className="size-3.5 animate-spin" />}
            </i>
            {progressWords({ stage })}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-small text-soft">You can close this page. The run goes on.{earlier}</p>
      <RefreshWhileReading everyMs={REFRESH_MS} giveUpMs={GIVE_UP_MS} />
    </section>
  );
}
