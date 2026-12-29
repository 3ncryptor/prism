import { useId, type ReactNode } from "react";

/** What every field looks like. 16 px text on a phone stops iOS from zooming in (app/globals.css). */
const CONTROL =
  "w-full min-h-(--control) rounded-lg border border-line-strong bg-float px-2 py-1 transition-colors duration-150 placeholder:text-soft " +
  "disabled:bg-sunk disabled:text-soft aria-[invalid=true]:border-bad";

export interface FieldText {
  label: string;
  hint?: ReactNode;
  error?: string;
}

interface ControlProps {
  id: string;
  className: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}

interface FieldProps extends FieldText {
  /** Shown at the right of the label, such as "Show" on a password. */
  action?: ReactNode;
  children: (control: ControlProps) => ReactNode;
}

/** Ties a label, hint and error to one control, so a screen reader reads them together. */
export function Field({ label, hint, error, action, children }: FieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");

  return (
    <div className="mt-4">
      <div className="mb-2 flex justify-between gap-4 font-medium">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      {children({
        id,
        className: CONTROL,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-small text-soft">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-small text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
