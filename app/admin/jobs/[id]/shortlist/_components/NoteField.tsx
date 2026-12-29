import { useState } from "react";

const MAX_NOTE = 300;

interface NoteFieldProps {
  name: string;
  saved: string;
  /** Answers with what went wrong, or null. */
  onSave: (note: string) => Promise<string | null>;
}

/** A note that saves itself when the officer leaves the field or presses Enter. */
export function NoteField({ name, saved, onSave }: NoteFieldProps) {
  const [note, setNote] = useState(saved);
  const [kept, setKept] = useState(saved);
  const [state, setState] = useState<string | null>(null);

  const save = async () => {
    const wanted = note.trim();
    if (wanted === kept) return;
    setState("Saving…");
    const error = await onSave(wanted);
    if (!error) setKept(wanted);
    setState(error ?? "Saved");
  };

  return (
    <>
      <input
        type="text"
        className="min-h-(--control) w-full rounded-lg border border-line-strong bg-float px-2 placeholder:text-soft"
        aria-label={`Note about ${name}`}
        placeholder="Add a note"
        maxLength={MAX_NOTE}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === "Enter" && save()}
      />
      <span role="status" className="text-small text-soft">
        {state}
      </span>
    </>
  );
}
