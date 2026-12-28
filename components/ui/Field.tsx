import { useId, type ReactNode } from "react";
import styles from "./Field.module.css";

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
    <div className={styles.field}>
      <div className={styles.top}>
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      {children({
        id,
        className: styles.control,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
