import type { Metadata } from "next";
import { SettingsHeader } from "@/app/admin/settings/_components/SettingsHeader";
import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";
import { Table } from "@/components/ui/Table";
import { requireRole } from "@/lib/auth/guard";
import { getScoring, type Scoring } from "@/lib/services/scoringService";
import styles from "../page.module.css";

export const metadata: Metadata = { title: "Scoring" };

const percent = (share: number) => `${Math.round(share * 100)}%`;

function marksOf({ marks }: Scoring): [string, string][] {
  return [
    ["Used, with a result", percent(marks.aResult)],
    ["Used in a project, job or club", percent(marks.bUsed)],
    ["A closely related skill was used", percent(marks.cRelated)],
    ["Only listed", percent(marks.dListed)],
    ["Not found", percent(marks.eNotShown)],
  ];
}

function groupsOf({ groups }: Scoring): [string, string][] {
  const misses = groups.goodCoreMisses === 1 ? "one core requirement" : `${groups.goodCoreMisses} core requirements`;
  return [
    ["Strong", `${groups.strong} or more, with every core requirement used`],
    ["Good", `${groups.good} or more, missing at most ${misses}`],
    ["Partial", `${groups.partial} or more`],
    ["Few matches", `Under ${groups.partial}`],
  ];
}

/** Read-only: the numbers were measured together, so changing one by hand would break the others. */
export default async function ScoringPage() {
  const { user } = await requireRole("ADMIN");
  const scoring = await getScoring(user.id);

  return (
    <>
      <SettingsHeader current="/admin/settings/scoring" />
      {!scoring ? (
        <EmptyState title="The scoring numbers can't be shown right now" action={<ButtonLink href="/admin/settings/scoring">Try again</ButtonLink>}>
          Nothing was changed or lost.
        </EmptyState>
      ) : (
        <>
          <p className={styles.lead}>
            Must-haves make up at least {percent(1 - scoring.score.nice)} of the requirements score, and a core one counts{" "}
            {scoring.score.coreWeight === 2 ? "double" : `${scoring.score.coreWeight} times`}. Experience counts only if the JD asks for it,
            for at most {percent(scoring.score.experienceMax)}.
          </p>
          <div className={styles.columns}>
            <section>
              <h2>What each proof is worth</h2>
              <Table caption="What each proof is worth">
                <tbody>
                  {marksOf(scoring).map(([proof, worth]) => (
                    <tr key={proof}>
                      <th scope="row">{proof}</th>
                      <td data-number>{worth}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </section>
            <section>
              <h2>Score for each group</h2>
              <Table caption="Score for each group">
                <tbody>
                  {groupsOf(scoring).map(([group, needs]) => (
                    <tr key={group}>
                      <th scope="row">{group}</th>
                      <td>{needs}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </section>
          </div>
          <p className={`muted ${styles.note}`}>Version {scoring.version}. Scoring changes only through a tested release.</p>
        </>
      )}
    </>
  );
}
