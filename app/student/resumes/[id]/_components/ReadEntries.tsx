import type { ResumeReading } from "@/lib/services/resumeService";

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
    <section className="mt-10">
      <h2>Everything Prism read</h2>
      <p className="mt-1 text-soft">Prism takes out your name, contact details and college. If you still see one, report it below.</p>
      <ul className="mt-2">
        {items.map(({ itemKey, type, title, text }) => (
          <li key={itemKey} className="border-b border-line">
            <details>
              <summary className="min-h-(--control) py-2">
                {title || TYPES[type]} {title && title !== TYPES[type] && <span className="text-soft">{TYPES[type]}</span>}
              </summary>
              <p className="pb-4 whitespace-pre-line text-soft">{text}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
