import { SkillSquare } from "@/components/student/SkillLevel";
import type { AskedSkill } from "@/lib/services/resumeService";
import type { SkillSummary } from "@/lib/services/skillSummary";

interface SkillListsProps {
  skills: SkillSummary;
  toShow: AskedSkill[];
}

/** Each skill, by how well the resume shows it. */
export function SkillLists({ skills: { shown, learning }, toShow }: SkillListsProps) {
  return (
    <>
      <h1>
        {shown.length === 0
          ? "No skill is shown in your work yet"
          : `${shown.length} ${shown.length === 1 ? "skill is" : "skills are"} shown in your work`}
      </h1>
      {shown.length === 0 ? (
        <p className="mt-1 text-soft">Name the skills you used in each project, job or club.</p>
      ) : (
        <ul className="mt-4">
          {shown.map(({ name, label, provenBy }) => (
            <li key={name} className="flex gap-2 border-b border-line py-2">
              <span className="flex h-5 items-center">
                <SkillSquare level="SHOWN" />
              </span>
              <span className="w-32 flex-none font-medium">{label}</span>
              <span className="min-w-0 text-soft">{provenBy.join(", ")}</span>
            </li>
          ))}
        </ul>
      )}
      <SkillsToShow skills={toShow} />
      {learning.length > 0 && (
        <section className="mt-10">
          <h2>Still learning</h2>
          <p className="mt-1 text-soft">These count once you use them in a project.</p>
          <p className="mt-2 flex items-center gap-2 font-medium">
            <SkillSquare level="LEARNING" /> {learning.map(({ label }) => label).join(", ")}
          </p>
        </section>
      )}
    </>
  );
}

/** Skills that are only named in a list, those that most open jobs ask for first. */
export function SkillsToShow({ skills }: { skills: AskedSkill[] }) {
  if (skills.length === 0) return null;
  return (
    <section className="mt-10">
      <h2>Listed, but no work shows it</h2>
      <p className="mt-1 text-soft">If you have used these, add a line that says where. If not, take them off.</p>
      <ul className="mt-2">
        {skills.map(({ label, jobs }) => (
          <li key={label} className="flex items-center gap-2 border-b border-line py-2">
            <SkillSquare level="LISTED" />
            <span className="min-w-0 flex-1 font-medium">{label}</span>
            {jobs > 0 && (
              <span className="text-soft">
                {jobs} open {jobs === 1 ? "job asks" : "jobs ask"} for it
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
