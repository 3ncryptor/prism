import type { ResumeReading } from "@/lib/services/resumeService";
import styles from "./ReadEntries.module.css";

const TYPES = {
  PROJECT: "Project",
  JOB: "Job",
  CLUB: "Club",
  CERTIFICATE: "Certificate",
  ACHIEVEMENT: "Achievement",
  SKILL_LIST: "Skills",
  OTHER: "Other",
} as const;

/** The text as Prism has it, so a student can see what went wrong before reporting it. */
export function ReadEntries({ items }: { items: ResumeReading["items"] }) {
  return (
    <section>
      <h2>Everything Prism read</h2>
      <p className="muted">Prism takes out your name, contact details and college. If you still see one, report it below.</p>
      <ul className={styles.entries}>
        {items.map(({ itemKey, type, title, text }) => (
          <li key={itemKey}>
            <details>
              <summary>
                {title || TYPES[type]} {title && title !== TYPES[type] && <span className="muted">{TYPES[type]}</span>}
              </summary>
              <p>{text}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
