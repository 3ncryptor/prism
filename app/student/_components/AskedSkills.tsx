import { SkillLevelMark } from "@/components/student/SkillLevel";
import type { StudentHome } from "@/lib/services/studentHomeService";

/** What the open jobs ask for most, beside what the student's resumes show. */
export function AskedSkills({ asked }: Pick<StudentHome, "asked">) {
  if (asked.length === 0) return null;
  const most = asked[0].jobs;
  const toAdd = asked.find(({ level }) => level === "LISTED");
  return (
    <section className="mt-10">
      <h2>What open jobs ask for most</h2>
      <ul className="mt-2">
        {asked.map(({ label, jobs, level }) => (
          <li
            key={label}
            className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 border-b border-line py-2 sm:grid-cols-[120px_1fr_64px_160px]"
          >
            <span className="font-medium">{label}</span>
            <span aria-hidden="true" className="h-2 rounded-full bg-sunk max-sm:order-last max-sm:col-span-2">
              <span className="block h-full rounded-full bg-data-2" style={{ width: `${(100 * jobs) / most}%` }} />
            </span>
            <span className="text-right text-soft tabular-nums">
              {jobs} {jobs === 1 ? "job" : "jobs"}
            </span>
            <SkillLevelMark level={level} />
          </li>
        ))}
      </ul>
      {toAdd && <p className="mt-4 text-soft">If you have used {toAdd.label}, say where in a project. A skills list alone counts for little.</p>}
    </section>
  );
}
