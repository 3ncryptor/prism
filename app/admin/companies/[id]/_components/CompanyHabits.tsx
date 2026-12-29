import type { CompanyHabits as Habits } from "@/lib/services/companyHabits";

interface CompanyHabitsProps {
  name: string;
  habits: Habits;
}

/** What the criteria of a company's jobs have in common. */
export function CompanyHabits({ name, habits: { jobs, skills, cgpa } }: CompanyHabitsProps) {
  return (
    <section className="wrap-anywhere">
      <h2>What {name} tends to want</h2>
      <p className="text-small text-soft">From {jobs} job descriptions</p>
      {skills.length === 0 && <p className="mt-3">No skill was asked for in more than one job.</p>}
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {skills.flatMap(({ inJobs, labels }) =>
          labels.map((label) => (
            <li key={label} className="rounded-md border border-line-strong px-2 py-0.5 text-small">
              <b className="font-medium">{label}</b>{" "}
              <span className="text-soft tabular-nums">
                {inJobs} of {jobs}
              </span>
            </li>
          )),
        )}
      </ul>
      {cgpa && (
        <p className="mt-3">
          {cgpa.lowest === cgpa.highest
            ? `CGPA cutoff ${cgpa.lowest.toFixed(1)}`
            : `CGPA cutoffs between ${cgpa.lowest.toFixed(1)} and ${cgpa.highest.toFixed(1)}`}
        </p>
      )}
    </section>
  );
}
