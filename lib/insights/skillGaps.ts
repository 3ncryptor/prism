import { sortBranches } from "@/lib/insights/bands";
import { countedStudents, UNKNOWN, type SeasonRecords } from "@/lib/insights/records";
import { peopleIn, shareOf, type People, type Share } from "@/lib/insights/share";

/** I3 Skills: what companies ask for that students can't show. */

/** What one student's resumes in use say about a skill. Work with it counts, also through a skill that implies it. */
export interface StudentSkill {
  studentId: string;
  skill: string;
  use: "USED" | "LISTED";
}

/** Starting values: a guide for what to do first, not a finding. They are sent along, so the page can say them. */
export const ADVICE_LIMITS = { gapBelow: 0.3, resumeHelpFrom: 0.15 };
export type Advice = "NO_GAP" | "RESUME_HELP" | "TRAINING";
const MOST_SKILLS = 30;

export interface SkillGap {
  skill: string;
  /** Jobs that ask for it. In `asChoice` of them another skill would do as well. */
  jobs: { count: number; asChoice: number; jobIds: string[] };
  withProof: Share & Pick<People, "studentIds">;
  onlyListed: People;
  /** Null under 10 students, when no share means anything. */
  advice: Advice | null;
  /** Of `withProof.studentIds`, those of the branch. */
  byBranch: ({ branch: string } & Share)[];
}

/** The most wanted skills first. */
export function findSkillGaps(records: SeasonRecords, skills: readonly StudentSkill[]): { gaps: SkillGap[]; leftOut: number } {
  const students = countedStudents(records);
  const byBranch = Map.groupBy(students, ({ branch }) => branch ?? UNKNOWN);
  const branches = sortBranches(byBranch.keys());
  const usesOf = Map.groupBy(skills, ({ skill }) => skill);
  const wanted = askedSkills(records);

  const gaps = wanted.slice(0, MOST_SKILLS).map(({ skill, jobs }) => {
    const useOf = new Map((usesOf.get(skill) ?? []).map(({ studentId, use }) => [studentId, use]));
    const idsWith = (use: StudentSkill["use"]) => students.filter(({ id }) => useOf.get(id) === use).map(({ id }) => id);
    const proven = idsWith("USED");
    const onlyListed = peopleIn(idsWith("LISTED"));
    const isProven = new Set(proven);
    return {
      skill,
      jobs,
      withProof: { ...shareOf(proven.length, students.length), studentIds: proven },
      onlyListed,
      advice: adviceFor(proven.length, onlyListed.count, students.length),
      byBranch: branches.map((branch) => {
        const own = byBranch.get(branch) ?? [];
        return { branch, ...shareOf(own.filter(({ id }) => isProven.has(id)).length, own.length) };
      }),
    };
  });
  return { gaps, leftOut: wanted.length - gaps.length };
}

function askedSkills({ jobs }: SeasonRecords): { skill: string; jobs: SkillGap["jobs"] }[] {
  const asked = jobs.flatMap(({ id: jobId, items }) => {
    const needed = new Set(items.filter(({ anyOf }) => !anyOf).flatMap(({ skills }) => skills));
    return [...new Set(items.flatMap(({ skills }) => skills))].map((skill) => ({ skill, jobId, isChoice: !needed.has(skill) }));
  });
  return [...Map.groupBy(asked, ({ skill }) => skill)]
    .map(([skill, all]) => ({
      skill,
      jobs: { count: all.length, asChoice: all.filter(({ isChoice }) => isChoice).length, jobIds: all.map(({ jobId }) => jobId) },
    }))
    .sort((a, b) => b.jobs.count - a.jobs.count || a.skill.localeCompare(b.skill));
}

/** Many who only list it: they may know it and haven't shown it. Few: they have yet to learn it. */
export function adviceFor(proven: number, onlyListed: number, students: number): Advice | null {
  if (shareOf(proven, students).share === null) return null;
  if (proven / students >= ADVICE_LIMITS.gapBelow) return "NO_GAP";
  return onlyListed / students >= ADVICE_LIMITS.resumeHelpFrom ? "RESUME_HELP" : "TRAINING";
}
