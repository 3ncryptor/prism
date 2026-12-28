import type { CompanyHabits as Habits } from "@/lib/services/companyHabits";
import styles from "./CompanyHabits.module.css";

interface CompanyHabitsProps {
  name: string;
  habits: Habits;
}

/** What the checklists of a company's jobs have in common. */
export function CompanyHabits({ name, habits: { jobs, skills, cgpa } }: CompanyHabitsProps) {
  return (
    <section className={styles.habits}>
      <h2>What {name} tends to want</h2>
      {skills.length === 0 && <p>No skill was asked for in more than one job.</p>}
      {skills.map(({ inJobs, labels }) => (
        <p key={inJobs}>
          Asked for in {inJobs} of {jobs} jobs: <strong>{labels.join(", ")}</strong>
        </p>
      ))}
      {cgpa && (
        <p>
          {cgpa.lowest === cgpa.highest
            ? `CGPA cutoff ${cgpa.lowest.toFixed(1)}`
            : `Lowest CGPA cutoff ${cgpa.lowest.toFixed(1)}, highest ${cgpa.highest.toFixed(1)}`}
        </p>
      )}
    </section>
  );
}
