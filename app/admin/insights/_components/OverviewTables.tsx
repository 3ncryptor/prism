import type { ReactNode } from "react";
import { cgpaRange, packageRange, sayShare, STEP_LABELS } from "@/app/admin/insights/_components/overviewWords";
import { PeopleCount } from "@/app/admin/insights/_components/PeoplePanel";
import { SeasonChangeList } from "@/app/admin/insights/_components/SeasonChangeList";
import { Table } from "@/components/ui/Table";
import { STEPS } from "@/lib/insights/funnel";
import { shareOf } from "@/lib/insights/share";
import type { SeasonView } from "@/lib/services/insightsService";

/** The same figures as the charts, as numbers. */
export function OverviewTables({ view }: { view: SeasonView }) {
  const { funnel, byBranch, byCgpa, packages, hires, standing, accepted, change } = view;
  const branchName = (branch: string) => (branch === "UNKNOWN" ? "No branch" : branch);
  return (
    <div className="mt-10 grid gap-10">
      <Section title="How far each branch got">
        <Table caption="Students of each branch at each step">
          <Head names={["Branch", ...STEPS.map((step) => STEP_LABELS[step]), "Share placed"]} />
          <tbody>
            {byBranch.map(({ branch, steps }) => (
              <tr key={branch}>
                <th scope="row">{branchName(branch)}</th>
                {STEPS.map((step) => (
                  <td key={step} data-number>
                    <PeopleCount
                      of={{
                        title: `${branchName(branch)}, ${STEP_LABELS[step].toLowerCase()}`,
                        studentIds: steps[step].studentIds,
                        leaveOut: ["BRANCH"],
                      }}
                    />
                  </td>
                ))}
                <td data-number>{sayShare(shareOf(steps.PLACED.count, steps.STUDENTS.count))}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">All</th>
              {funnel.map(({ step, studentIds }) => (
                <td key={step} data-number>
                  <PeopleCount of={{ title: STEP_LABELS[step], studentIds }} />
                </td>
              ))}
              <td data-number>{sayShare(view.kpis.placed)}</td>
            </tr>
          </tbody>
        </Table>
      </Section>
      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Where everyone is today">
          <Counts
            head={["Status", "Students"]}
            rows={[
              { name: "Placed", studentIds: standing.placed.studentIds },
              { name: "In process", studentIds: standing.inProcess.studentIds },
              { name: "Not placed", studentIds: standing.notPlaced.studentIds },
            ]}
          />
        </Section>
        <Section title="By company">
          <Counts head={["Company", "Placed"]} rows={hires.map(({ company, studentIds }) => ({ name: company, studentIds }))} />
        </Section>
        <Section title="By CGPA">
          <Table caption="Students and placed students by CGPA">
            <Head names={["CGPA", "Students", "Placed"]} />
            <tbody>
              {byCgpa.bins.map((bin) => (
                <tr key={cgpaRange(bin)}>
                  <th scope="row">{cgpaRange(bin)}</th>
                  <td data-number>
                    <PeopleCount of={{ title: `CGPA ${cgpaRange(bin).toLowerCase()}`, studentIds: bin.studentIds, leaveOut: ["CGPA"] }} />
                  </td>
                  <td data-number>
                    <PeopleCount
                      of={{ title: `CGPA ${cgpaRange(bin).toLowerCase()}, placed`, studentIds: bin.placed.studentIds, leaveOut: ["CGPA"] }}
                    />
                  </td>
                </tr>
              ))}
              <tr>
                <th scope="row">Not given</th>
                <td data-number>
                  <PeopleCount of={{ title: "No CGPA", studentIds: byCgpa.unknown.studentIds }} />
                </td>
                <td />
              </tr>
            </tbody>
          </Table>
        </Section>
        <Section title="By package">
          <Counts
            head={["Lakh a year", "Placed"]}
            rows={[
              ...packages.bins.map((bin) => ({ name: packageRange(bin), studentIds: bin.studentIds })),
              { name: "Not recorded", studentIds: packages.unknown.studentIds },
            ]}
          />
        </Section>
        <Section title="Placed so far">
          <Table caption="Students placed so far, by day">
            <Head names={["Day", "That day", "So far"]} />
            <tbody>
              {accepted.thisSeason.map(({ day, count, soFar }) => (
                <tr key={day}>
                  <th scope="row">{day}</th>
                  <td data-number>{count}</td>
                  <td data-number>{soFar}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Section>
        {change && (
          <Section title="Why it changed since last season">
            <SeasonChangeList change={change} />
          </Section>
        )}
      </div>
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="min-w-0">
    <h2 className="mb-2">{title}</h2>
    {children}
  </section>
);

const Head = ({ names }: { names: string[] }) => (
  <thead>
    <tr>
      {names.map((name, index) => (
        <th key={name} scope="col" data-number={index > 0 ? true : undefined}>
          {name}
        </th>
      ))}
    </tr>
  </thead>
);

function Counts({ head, rows }: { head: [string, string]; rows: { name: string; studentIds: string[] }[] }) {
  return (
    <Table caption={`${head[1]} by ${head[0].toLowerCase()}`}>
      <Head names={head} />
      <tbody>
        {rows.map(({ name, studentIds }) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td data-number>
              <PeopleCount of={{ title: name, studentIds }} />
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
