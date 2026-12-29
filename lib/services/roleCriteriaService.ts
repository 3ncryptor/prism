import { RESUME_ROLES, type ResumeRole } from "@/lib/config/resumeRoles";
import { roleCriteriaRepository } from "@/lib/db/repositories/roleCriteriaRepository";
import { ApiError } from "@/lib/http/errors";
import type { Rule } from "@/lib/schemas/checklist";
import type { RoleCriteria, RoleCriteriaInput } from "@/lib/schemas/roleCriteria";
import { recordAudit } from "@/lib/services/auditService";
import { getSkills } from "@/lib/services/skillService";

/** The team's usual criteria, as the drafting job gets them. ai/prism/documents/usual.py has the same fields. */
export interface UsualCriteria {
  role: string;
  mustHaves: { name: string; label: string }[];
  minCgpa: number | null;
  branches: string[];
}

export const getRoleCriteria = (role: ResumeRole): Promise<RoleCriteria> => roleCriteriaRepository.get(role);

export async function saveRoleCriteria({ role, ...criteria }: RoleCriteriaInput, officerId: string): Promise<RoleCriteria> {
  const known = new Set((await getSkills()).map(({ name }) => name));
  const unknown = criteria.mustHaves.find((name) => !known.has(name));
  if (unknown) throw new ApiError("INVALID", "Check the values you entered.", { mustHaves: `"${unknown}" is not on the skill list.` });
  const saved = { ...criteria, mustHaves: [...new Set(criteria.mustHaves)], branches: [...new Set(criteria.branches)] };
  await roleCriteriaRepository.save(role, saved, officerId);
  await recordAudit({ action: "ROLE_CRITERIA_CHANGED", actorId: officerId, targetId: role });
  return saved;
}

/** Copied into the work of a new job, so a later change never reaches it. */
export async function findUsualCriteria(role: ResumeRole): Promise<UsualCriteria> {
  const [{ mustHaves, minCgpa, branches }, skills] = await Promise.all([getRoleCriteria(role), getSkills()]);
  const labelOf = new Map(skills.map(({ name, label }) => [name, label]));
  // A skill may have been removed from the list since.
  const known = mustHaves.flatMap((name) => (labelOf.has(name) ? [{ name, label: labelOf.get(name)! }] : []));
  return { role: RESUME_ROLES[role], mustHaves: known, minCgpa, branches };
}

/** The part that shuts students out, as the rules of a checklist. */
export const toRules = ({ minCgpa, branches }: RoleCriteria): Rule[] => [
  ...(minCgpa === null ? [] : [{ type: "MIN_CGPA" as const, value: minCgpa, blocking: true }]),
  ...(branches.length === 0 ? [] : [{ type: "BRANCH" as const, anyOf: [...branches], blocking: true }]),
];
