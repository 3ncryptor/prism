import { Status } from "@/components/ui/Status";
import type { ChecklistView } from "@/lib/services/jobService";
import styles from "./DraftNotes.module.css";

type Notes = Pick<ChecklistView, "notes" | "hasOrder" | "jdText">;

/** What the officer should know before trusting the draft. */
export function DraftNotes({ checklist: { notes, hasOrder, jdText } }: { checklist: Notes }) {
  return (
    <div className={styles.notes}>
      {hasOrder && (
        <p>
          <Status tone="warning" icon="warning">
            This JD holds text that tries to give orders to AI. Prism did not follow it. Read the JD before you approve.
          </Status>
        </p>
      )}
      {notes.length > 0 && (
        <ul>
          {notes.map((note) => (
            <li key={note}>
              <Status tone="warning">{note}</Status>
            </li>
          ))}
        </ul>
      )}
      {jdText && (
        <details>
          <summary>The JD, as Prism read it</summary>
          <p className={styles.jd}>{jdText}</p>
        </details>
      )}
    </div>
  );
}
