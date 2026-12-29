import { cgpaBand } from "@/lib/insights/bands";
import type { Facts } from "@/lib/insights/explain";
import { listsCoreOnly } from "@/lib/insights/leftBehind";
import { sentGroupOf } from "@/lib/insights/outcomes";
import type { SeasonEntry, SeasonJob, SeasonStudent } from "@/lib/insights/records";
import type { StudentSkill } from "@/lib/insights/skillGaps";
import { RESUME_ROLES, type ResumeRole } from "@/lib/config/resumeRoles";
import type { ItemMark } from "@/lib/schemas/runResult";

/**
 * What "Explain" compares. Never gender, religion, caste or region: Prism doesn't hold them, and nothing
 * that stands in for them, such as a name, belongs on this list.
 */
export const FACTS = ["BRANCH", "CGPA", "HAS_RESUME", "RESUME_ROLE", "LISTS_MORE_THAN_SHOWN", "JOB_ROLE", "COMPANY", "GROUP", "CORE_ONLY_LISTED"] as const;
export type Fact = (typeof FACTS)[number];

const yesNo = (is: boolean): string => (is ? "yes" : "no");
const basics = ({ branch, cgpa }: SeasonStudent): Facts => ({ BRANCH: branch, CGPA: cgpa === null ? null : cgpaBand(cgpa) });

/** A student can have several resumes, so each role is a fact of its own, such as "RESUME_ROLE:SDE". */
export function studentFacts(student: SeasonStudent, skills: readonly StudentSkill[]): Facts {
  const hasResume = student.roles.length > 0;
  const used = skills.filter(({ use }) => use === "USED").length;
  const roles = Object.keys(RESUME_ROLES) as ResumeRole[];
  return {
    ...basics(student),
    HAS_RESUME: yesNo(hasResume),
    ...Object.fromEntries(roles.map((role) => [`RESUME_ROLE:${role}`, hasResume ? yesNo(student.roles.includes(role)) : null])),
    LISTS_MORE_THAN_SHOWN: hasResume ? yesNo(skills.length - used > used) : null,
  };
}

/** One student sent to one company. */
export function entryFacts(entry: SeasonEntry, student: SeasonStudent, job: SeasonJob, marks: readonly ItemMark[]): Facts {
  const group = sentGroupOf(entry);
  return {
    ...basics(student),
    JOB_ROLE: job.role,
    COMPANY: job.companyId,
    GROUP: group === "UNKNOWN" ? null : group,
    CORE_ONLY_LISTED: marks.length > 0 ? yesNo(listsCoreOnly(job.items, marks)) : null,
  };
}

/** For a group that was chosen by a fact, which would only repeat the choice. */
export function leaveOut(facts: Facts, names: readonly Fact[]): Facts {
  return Object.fromEntries(Object.entries(facts).filter(([name]) => !names.some((left) => name.split(":")[0] === left)));
}
