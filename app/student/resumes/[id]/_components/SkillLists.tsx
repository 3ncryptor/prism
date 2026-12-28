import { Status } from "@/components/ui/Status";
import type { SkillSummary } from "@/lib/services/skillSummary";
import styles from "./SkillLists.module.css";

const names = (skills: { label: string }[]) => skills.map(({ label }) => label).join(", ");

/** The skills of each entry together, in the order of the page. */
function byEntry(shown: SkillSummary["shown"]) {
  const titles = [...new Set(shown.flatMap(({ provenBy }) => provenBy))];
  return titles.map((title) => ({ title, skills: shown.filter(({ provenBy }) => provenBy.includes(title)) }));
}

export function SkillLists({ skills }: { skills: SkillSummary }) {
  const { shown, listed, learning } = skills;

  return (
    <>
      <section>
        <h2>Shown in your work</h2>
        {shown.length === 0 && (
          <p>Prism found no skill used in a project, job or club. Name the skills you used in each one.</p>
        )}
        <ul className={styles.entries}>
          {byEntry(shown).map(({ title, skills: used }) => (
            <li key={title}>
              <Status tone="good">
                <strong>{names(used)}</strong>
              </Status>
              <p className="muted">{title}</p>
            </li>
          ))}
        </ul>
      </section>
      {listed.length > 0 && (
        <section>
          <h2>Listed, but no proof</h2>
          <p className={styles.names}>
            <Status tone="warning">
              <strong>{names(listed)}</strong>
            </Status>
          </p>
          <p>Add where you used them, or companies may not count them.</p>
        </section>
      )}
      {learning.length > 0 && (
        <section>
          <h2>Still learning</h2>
          <p className={styles.names}>
            <Status tone="quiet">{names(learning)}</Status>
          </p>
          <p>These count once you use them in a project.</p>
        </section>
      )}
    </>
  );
}
