import type { Metadata } from "next";
import { DashboardPage } from "@/app/admin/insights/_components/DashboardPage";
import { readFilter } from "@/lib/insights/filterAddress";
import { percent } from "@/app/admin/insights/_components/overviewWords";
import { PeopleCount } from "@/app/admin/insights/_components/PeoplePanel";
import { Status } from "@/components/ui/Status";
import { Table } from "@/components/ui/Table";
import { requireRole } from "@/lib/auth/guard";
import type { Advice } from "@/lib/insights/skillGaps";
import { getInsights, type SkillsView } from "@/lib/services/insightsService";

export const metadata: Metadata = { title: "Skills that companies ask for" };

/** Darker with more students. Text on the two darkest steps needs the light ink. */
const shade = (share: number) => ({ background: `color-mix(in oklab, var(--data-3) ${Math.round(share * 70)}%, transparent)` });

/** I3: what companies ask for that students can't show. Spec: buildPlan.md section 8.6. */
export default async function SkillsPage({ searchParams }: PageProps<"/admin/insights/skills">) {
  await requireRole("ADMIN");
  const filter = readFilter(await searchParams);
  const view = (await getInsights("skills", filter)) as SkillsView;
  const { skills, leftOut, jobs, adviceLimits } = view;
  const branches = skills[0]?.byBranch.filter(({ total }) => total > 0).map(({ branch }) => branch) ?? [];

  return (
    <DashboardPage
      path="/admin/insights/skills"
      title={view.summary}
      filter={filter}
      season={view.season}
      seasons={view.seasons}
      people={view.people}
    >
      {skills.length > 0 && (
        <>
          <h2 className="mt-10">The skills that jobs ask for</h2>
          <p className="mb-2 text-soft">
            Of {jobs.length} {jobs.length === 1 ? "job" : "jobs"}. A student who only lists a skill may know it, and has not shown where they used it.
          </p>
          <Table caption="Skills that jobs ask for, and students who show them" stacks>
            <thead>
              <tr>
                <th scope="col">Skill</th>
                <th scope="col" data-number>
                  Jobs
                </th>
                <th scope="col" className="w-1/3">
                  <span className="mr-1 inline-block size-2 rounded-sm bg-data-2" aria-hidden="true" /> shown in work{" "}
                  <span className="mr-1 ml-2 inline-block size-2 rounded-sm bg-data-4" aria-hidden="true" /> only listed
                </th>
                <th scope="col" data-number>
                  Show it
                </th>
                <th scope="col" data-number>
                  Only list it
                </th>
                <th scope="col">What would help</th>
              </tr>
            </thead>
            <tbody>
              {skills.map(({ skill, label, jobs: asking, withProof, onlyListed, advice }) => (
                <tr key={skill}>
                  <th scope="row">{label}</th>
                  <td data-number data-label="Jobs">
                    {asking.count}
                  </td>
                  <td>
                    <span aria-hidden="true" className="flex h-5 items-center">
                      <span className="flex h-2 w-full gap-px overflow-hidden rounded-full bg-sunk">
                        <span className="bg-data-2" style={{ width: `${(100 * withProof.count) / Math.max(1, withProof.total)}%` }} />
                        <span className="bg-data-4" style={{ width: `${(100 * onlyListed.count) / Math.max(1, withProof.total)}%` }} />
                      </span>
                    </span>
                  </td>
                  <td data-number data-label="Show it">
                    <PeopleCount of={{ title: `Show ${label}`, studentIds: withProof.studentIds }} />
                  </td>
                  <td data-number data-label="Only list it">
                    <PeopleCount of={{ title: `Only list ${label}`, studentIds: onlyListed.studentIds }} />
                  </td>
                  <td>{advice && <AdviceStatus advice={advice} />}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="mt-2 text-small text-soft">
            A gap means under {percent(adviceLimits.gapBelow)} of students show the skill. If {percent(adviceLimits.resumeHelpFrom)} or more only list
            it, help with the resume is the shorter way. These limits are a guide.
            {leftOut > 0 && ` ${leftOut} skills that fewer jobs ask for are left out.`}
          </p>
          <h2 className="mt-10 mb-2">Who shows them, by branch</h2>
          <Table caption="Share of each branch that shows a skill in their work">
            <thead>
              <tr>
                <th scope="col">Skill</th>
                {branches.map((branch) => (
                  <th key={branch} scope="col" data-number>
                    {branch === "UNKNOWN" ? "No branch" : branch}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {skills.map(({ skill, label, byBranch }) => (
                <tr key={skill}>
                  <th scope="row">{label}</th>
                  {byBranch
                    .filter(({ branch }) => branches.includes(branch))
                    .map(({ branch, count, total, share }) => (
                      <td key={branch} data-number style={shade(count / total)} className="px-2!">
                        {share === null ? `${count} of ${total}` : percent(share)}
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
    </DashboardPage>
  );
}

function AdviceStatus({ advice }: { advice: Advice }) {
  if (advice === "NO_GAP") return <span className="text-soft">No gap</span>;
  return advice === "RESUME_HELP" ? (
    <Status tone="quiet" icon="half">
      Resume help
    </Status>
  ) : (
    <Status tone="warning">Training</Status>
  );
}
