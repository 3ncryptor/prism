import type { Metadata } from "next";
import { RoleCriteriaForm } from "@/app/admin/settings/_components/RoleCriteriaForm";
import { SettingsHeader } from "@/app/admin/settings/_components/SettingsHeader";
import { Tabs } from "@/components/layout/Tabs";
import { requireRole } from "@/lib/auth/guard";
import { RESUME_ROLES, type ResumeRole } from "@/lib/config/resumeRoles";
import { logger } from "@/lib/logger";
import { countApplicants } from "@/lib/services/checklistService";
import { getRoleCriteria, toRules } from "@/lib/services/roleCriteriaService";
import { getSkills } from "@/lib/services/skillService";

export const metadata: Metadata = { title: "Criteria by role" };

const PATH = "/admin/settings/roles";
const ROLES = Object.keys(RESUME_ROLES) as ResumeRole[];

/** The same meanings as ai/prism/judge/roles.py, in fewer words. */
const MEANINGS: Record<ResumeRole, string> = {
  SDE: "building web, mobile, backend or systems software",
  AI: "building with models, or training and testing them",
  DATA: "SQL, dashboards, statistics and data pipelines",
  PRODUCT: "user research, product specs and roadmaps",
  CONSULTING: "case competitions, market research and client projects",
};

const hrefOf = (role: ResumeRole) => `${PATH}?role=${role}`;

/** The usual criteria of each role (D122). `?role=` chooses it. Spec: buildPlan.md sections 8.7 and 10. */
export default async function CriteriaByRolePage({ searchParams }: PageProps<"/admin/settings/roles">) {
  const { user } = await requireRole("ADMIN");
  const wanted = (await searchParams).role;
  const role = ROLES.find((one) => one === wanted) ?? "SDE";
  const roleName = RESUME_ROLES[role];
  const [criteria, skills] = await Promise.all([getRoleCriteria(role), getSkills()]);
  const rules = toRules(criteria);
  const count = rules.length > 0 ? await countOrNull(rules, user.id) : null;

  return (
    <>
      <SettingsHeader
        current={PATH}
        title="A new job starts from its role's usual criteria"
        summary="Nobody types them twice. Where the JD says something else, the JD counts, and the job's page says so. Jobs you already have don't change."
      />
      <Tabs label="Role" current={hrefOf(role)} tabs={ROLES.map((one) => ({ href: hrefOf(one), label: RESUME_ROLES[one] }))} />
      <p className="mt-4 text-soft">
        {roleName} means {MEANINGS[role]}.{count && ` ${count.excluded} of ${count.students} students miss the saved cutoffs.`}
      </p>
      <RoleCriteriaForm key={role} role={role} roleName={roleName} criteria={criteria} skills={skills.map(({ name, label }) => ({ name, label }))} />
    </>
  );
}

/** The count is a help. Without the AI service the criteria can still be changed. */
async function countOrNull(rules: ReturnType<typeof toRules>, officerId: string) {
  try {
    return await countApplicants(rules, officerId);
  } catch (error) {
    logger.warn({ err: error }, "The usual criteria are shown without a count");
    return null;
  }
}
