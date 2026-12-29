import type { Metadata } from "next";
import Link from "next/link";
import { DashboardPage } from "@/app/admin/insights/_components/DashboardPage";
import { readFilter, withFilter } from "@/lib/insights/filterAddress";
import { PeopleButton } from "@/app/admin/insights/_components/PeoplePanel";
import { StopList } from "@/app/admin/insights/_components/StopList";
import { STOP_WORDS } from "@/app/admin/insights/_components/stopWords";
import { ButtonLink } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Table } from "@/components/ui/Table";
import { requireRole } from "@/lib/auth/guard";
import { STOPS, type Stop } from "@/lib/insights/leftBehind";
import { GROUP_NAMES } from "@/lib/results/words";
import type { Group } from "@/lib/schemas/run";
import { getInsights, type LeftBehindView } from "@/lib/services/insightsService";

export const metadata: Metadata = { title: "Not placed yet" };

const PATH = "/admin/insights/left-behind";
const FIRST_ROWS = 20;

/** I2: what stopped each student who is on no shortlist. `?stop=` chooses the students below. Spec: buildPlan.md section 8.6. */
export default async function LeftBehindPage({ searchParams }: PageProps<"/admin/insights/left-behind">) {
  await requireRole("ADMIN");
  const params = await searchParams;
  const filter = readFilter(params);
  const view = (await getInsights("left-behind", filter)) as LeftBehindView;
  const stops = view.stops.filter(({ count }) => count > 0);
  const chosen = chooseStop(stops, params.stop);
  const personOf = new Map(view.people.map((person) => [person.id, person]));
  const rows = params.all === "" ? chosen?.students : chosen?.students.slice(0, FIRST_ROWS);

  return (
    <DashboardPage path={PATH} title={view.summary} filter={filter} season={view.season} seasons={view.seasons} people={view.people}>
      {chosen && rows && (
        <>
          <h2 className="mt-10">What stopped them first</h2>
          <p className="text-soft">Each student is counted once. Choose a line to see its students.</p>
          <StopList current={chosen.stop} stops={stops.map(({ stop, count }) => ({ stop, count, href: withFilter(PATH, filter, { stop }) }))} />
          <div className="mt-10 mb-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <h2>
              {STOP_WORDS[chosen.stop].name}, {chosen.count}
            </h2>
            <div className="flex flex-wrap items-center gap-6">
              <CopyButton
                key={chosen.stop}
                text={chosen.students.map(({ studentId }) => personOf.get(studentId)?.email ?? "").join(", ")}
                label={chosen.count === 1 ? "Copy the email" : `Copy ${chosen.count} emails`}
              />
              <PeopleButton of={{ title: STOP_WORDS[chosen.stop].name, studentIds: chosen.studentIds }} className="text-accent hover:underline">
                Compare with the others
              </PeopleButton>
            </div>
          </div>
          <Table caption={STOP_WORDS[chosen.stop].name} stacks>
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Branch</th>
                <th scope="col">Best result</th>
                <th scope="col" data-number>
                  Missed by
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ studentId, best, placesBehind }) => (
                <tr key={studentId}>
                  <th scope="row">
                    <Link href={`/admin/students/${studentId}`}>{personOf.get(studentId)?.name}</Link>
                  </th>
                  <td data-label="Branch">{personOf.get(studentId)?.branch ?? "Not given"}</td>
                  <td>
                    {best ? (
                      <>
                        <Link href={`/admin/jobs/${best.job.id}/results?group=${best.group}`}>
                          {best.job.company}, {best.job.title}
                        </Link>{" "}
                        <span className="text-soft">
                          {GROUP_NAMES[best.group as Group]}
                          {best.score !== null && ` ${best.score}`}
                        </span>
                      </>
                    ) : (
                      <span className="text-soft">None</span>
                    )}
                  </td>
                  <td data-number data-label="Missed by">
                    {placesBehind !== null && `${placesBehind} ${placesBehind === 1 ? "place" : "places"}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          {rows.length < chosen.count && (
            <ButtonLink className="mt-4" scroll={false} href={`${withFilter(PATH, filter, { stop: chosen.stop })}&all=`}>
              Show all {chosen.count}
            </ButtonLink>
          )}
        </>
      )}
    </DashboardPage>
  );
}

/** Without a choice: the students who only need a second look, because the team can help them today. */
function chooseStop(stops: LeftBehindView["stops"], wanted: string | string[] | undefined): LeftBehindView["stops"][number] | undefined {
  const asked = STOPS.find((stop) => stop === wanted) as Stop | undefined;
  const largest = stops.toSorted((a, b) => b.count - a.count)[0];
  return stops.find(({ stop }) => stop === (asked ?? "RANKED_BELOW")) ?? largest;
}
