import { MatchButton } from "@/app/admin/jobs/[id]/results/_components/MatchButton";
import { isWorking, progressWords } from "@/app/admin/jobs/[id]/results/_components/runWords";
import { RefreshWhileReading } from "@/components/shared/RefreshWhileReading";
import { FormActions } from "@/components/ui/FormActions";
import { Message, Status } from "@/components/ui/Status";
import type { RunView } from "@/lib/services/runService";
import styles from "./RunProgress.module.css";

/** A run takes a few seconds. */
const REFRESH_MS = 2_000;
const GIVE_UP_MS = 10 * 60_000;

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

  return (
    <div className={styles.progress}>
      <div role="status">
        <Status tone="quiet" icon="clock">
          {progressWords(run)}
        </Status>
      </div>
      <p className="muted small">
        You can close this page. The run goes on.{earlier}
      </p>
      <RefreshWhileReading everyMs={REFRESH_MS} giveUpMs={GIVE_UP_MS} />
    </div>
  );
}
