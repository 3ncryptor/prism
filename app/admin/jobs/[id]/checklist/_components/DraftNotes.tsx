import type { ReactNode } from "react";
import { Status } from "@/components/ui/Status";
import type { ChecklistView } from "@/lib/services/jobService";

type Notes = Pick<ChecklistView, "notes" | "hasOrder" | "jdText" | "notCheckable" | "unfair">;

const quoted = (texts: string[]) => texts.map((text) => `"${text}"`).join(", ");

/** What the officer should know before trusting the draft. */
export function DraftNotes({ checklist: { notes, hasOrder, jdText, notCheckable, unfair } }: { checklist: Notes }) {
  return (
    <div className="mt-4 grid max-w-184 gap-2">
      {hasOrder && (
        <p>
          <Status tone="warning" icon="warning">
            This JD holds text that tries to give orders to AI. Prism did not follow it. Read the JD before you approve.
          </Status>
        </p>
      )}
      {notes.length > 0 && (
        <ul className="grid gap-1">
          {notes.map((note) => (
            <li key={note}>
              <Status tone={note.includes("usual criteria") ? "quiet" : "warning"}>{note}</Status>
            </li>
          ))}
        </ul>
      )}
      {notCheckable.length > 0 && <LeftOut why="Left out, because a resume can't show it:">{quoted(notCheckable)}</LeftOut>}
      {unfair.length > 0 && <LeftOut why="Left out, because it isn't about the work:">{quoted(unfair)}</LeftOut>}
      {jdText && (
        <details>
          <summary className="w-fit cursor-pointer text-accent">The JD, as Prism read it</summary>
          <p className="mt-2 max-h-96 overflow-y-auto rounded-xl bg-sunk p-4 [overflow-wrap:anywhere] whitespace-pre-wrap">{jdText}</p>
        </details>
      )}
    </div>
  );
}

function LeftOut({ why, children }: { why: string; children: ReactNode }) {
  return (
    <p className="[overflow-wrap:anywhere]">
      <span className="text-soft">{why}</span> {children}
    </p>
  );
}
