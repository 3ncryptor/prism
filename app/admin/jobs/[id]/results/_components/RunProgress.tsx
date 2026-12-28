import { MatchButton } from "@/app/admin/jobs/[id]/results/_components/MatchButton";
import { isWorking, pauseWords, progressWords } from "@/app/admin/jobs/[id]/results/_components/runWords";
import { RefreshWhileReading } from "@/components/shared/RefreshWhileReading";
import { FormActions } from "@/components/ui/FormActions";
import { Message, Status } from "@/components/ui/Status";
import type { RunView } from "@/lib/services/runService";
import styles from "./RunProgress.module.css";

const REFRESH_MS = 10_000;
/** A run may wait for tomorrow's free limit, so a page left open keeps asking for a day. */
const GIVE_UP_MS = 24 * 60 * 60_000;

interface RunProgressProps {
  run: RunView;
  /** The list below belongs to an earlier run. */
  isEarlierShown: boolean;
  now: Date;
}

/** What the newest run is doing, or why it failed. Nothing once it is done. */
export function RunProgress({ run, isEarlierShown, now }: RunProgressProps) {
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

  const { total, read, notRead } = run.reading;
  return (
    <div className={styles.progress}>
      <div role="status">
        <Status tone={run.pause ? "warning" : "quiet"} icon="clock">
          {run.pause ? pauseWords(run.pause, now) : progressWords(run)}
        </Status>
      </div>
      {run.stage === "READING" && total > 0 && (
        <progress value={read + notRead} max={total} aria-label="Resumes read" className={styles.bar} />
      )}
      <p className="muted small">
        {run.pause && total > 0 && `${read + notRead} of ${total} are read. `}You can close this page. The run goes on.{earlier}
      </p>
      <RefreshWhileReading everyMs={REFRESH_MS} giveUpMs={GIVE_UP_MS} />
    </div>
  );
}
