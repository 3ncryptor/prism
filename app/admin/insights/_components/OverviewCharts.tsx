import { Bars } from "@/app/admin/insights/_components/Bars";
import { Columns } from "@/app/admin/insights/_components/Columns";
import { Donut } from "@/app/admin/insights/_components/Donut";
import {
  cgpaRange,
  packageRange,
  sayBranches,
  sayCgpa,
  sayHires,
  sayPackages,
  sayShare,
  sayStanding,
  sayTrend,
  STEP_LABELS,
} from "@/app/admin/insights/_components/overviewWords";
import { Panel } from "@/app/admin/insights/_components/Panel";
import { SeasonChangeList } from "@/app/admin/insights/_components/SeasonChangeList";
import { TrendChart } from "@/app/admin/insights/_components/TrendChart";
import { shareOf } from "@/lib/insights/share";
import type { SeasonView } from "@/lib/services/insightsService";

const MOST_COMPANIES = 8;
const STILL_RUNNING_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/** The answers of the season as charts. Every mark opens the students behind it. */
export function OverviewCharts({ view, today }: { view: SeasonView; today: string }) {
  const { standing, funnel, byBranch, byCgpa, packages, hires, change, summary } = view;
  const all = funnel[0].count;
  const mostHires = hires[0]?.count ?? 1;
  const trend = toTrend(view, today);

  return (
    <div className="mt-10 grid gap-x-10 gap-y-10 lg:grid-cols-2">
      {trend && (
        <Panel isWide title={sayTrend(view, today)} note="Students placed so far">
          <TrendChart {...trend} />
        </Panel>
      )}
      <Panel isWide title={summary} note="How far students got this season. Each number counts everyone who reached that step.">
        <Bars
          bars={funnel.map(({ step, count, studentIds, lost }, index) => ({
            key: step,
            label: STEP_LABELS[step],
            part: count / all,
            value: index === 0 ? `${count}` : `${count}, lost ${lost.count}`,
            people: { title: STEP_LABELS[step], studentIds },
          }))}
        />
      </Panel>
      <Panel title={sayStanding(view)} note="Where everyone is today">
        <Donut
          slices={[
            { key: "placed", label: "Placed", color: "var(--data-1)", people: { title: "Placed", studentIds: standing.placed.studentIds } },
            {
              key: "inProcess",
              label: "In process",
              color: "var(--data-3)",
              people: { title: "In process", studentIds: standing.inProcess.studentIds },
            },
            {
              key: "notPlaced",
              label: "Not placed",
              color: "var(--data-none)",
              people: { title: "Not placed", studentIds: standing.notPlaced.studentIds },
            },
          ]}
        />
      </Panel>
      <Panel title={sayBranches(view)} note="Share of each branch that is placed">
        <Bars
          bars={byBranch.map(({ branch, steps }) => {
            const name = branch === "UNKNOWN" ? "No branch" : branch;
            const share = shareOf(steps.PLACED.count, steps.STUDENTS.count);
            return {
              key: branch,
              label: name,
              part: share.count / Math.max(1, share.total),
              value: sayShare(share),
              people: { title: `${name}, placed`, studentIds: steps.PLACED.studentIds, leaveOut: ["BRANCH"] },
            };
          })}
        />
      </Panel>
      <Panel
        title={sayCgpa(view)}
        note={
          <>
            <Key color="var(--data-2)" /> placed <Key color="var(--data-none)" /> not placed
            {byCgpa.unknown.count > 0 && `. ${byCgpa.unknown.count} gave no CGPA`}
          </>
        }
      >
        <Columns
          axis="CGPA"
          columns={byCgpa.bins.map((bin) => ({
            key: cgpaRange(bin),
            label: bin.from === null ? `<${bin.to}` : bin.to === null ? `${bin.from}+` : `${bin.from}`,
            count: bin.count,
            marked: bin.placed.count,
            tip: `${cgpaRange(bin)}: ${bin.placed.count} of ${bin.count} placed`,
            people: { title: `CGPA ${cgpaRange(bin).toLowerCase()}`, studentIds: bin.studentIds, leaveOut: ["CGPA"] },
          }))}
        />
      </Panel>
      <Panel
        title={sayPackages(view)}
        note={packages.unknown.count > 0 ? `${packages.unknown.count} placed without a package on record` : "Placed students by package"}
      >
        {packages.bins.length === 0 && <p className="mt-2 text-soft">Add packages on the Outcomes page of a job to see them here.</p>}
        {packages.bins.length > 0 && (
          <Columns
            axis="Lakh a year"
            columns={packages.bins.map((bin) => ({
              key: packageRange(bin),
              label: bin.to === null ? `${bin.from}+` : `${bin.from}`,
              count: bin.count,
              tip: `${packageRange(bin)} lakh: ${bin.count} ${bin.count === 1 ? "student" : "students"}`,
              people: { title: `${packageRange(bin)} lakh a year`, studentIds: bin.studentIds },
            }))}
          />
        )}
      </Panel>
      {hires.length > 0 && (
        <Panel
          title={sayHires(view)}
          note={hires.length > MOST_COMPANIES ? `The ${MOST_COMPANIES} with the most, of ${hires.length}` : "Accepted offers, by company"}
        >
          <Bars
            hasLongNames
            bars={hires.slice(0, MOST_COMPANIES).map(({ company, count, studentIds }) => ({
              key: company,
              label: company,
              part: count / mostHires,
              value: `${count}`,
              people: { title: `Placed at ${company}`, studentIds },
            }))}
          />
        </Panel>
      )}
      {change && (
        <Panel
          title="Why it changed since last season"
          note={`Placed by this date: ${sayShare(change.after)}. Last season: ${sayShare(change.before)}`}
        >
          <SeasonChangeList change={change} />
        </Panel>
      )}
    </div>
  );
}

const Key = ({ color }: { color: string }) => <span aria-hidden="true" className="inline-block size-2 rounded-sm" style={{ background: color }} />;

/** Both seasons on one calendar, from the first acceptance of either. Null when nobody accepted. */
function toTrend({ accepted: { thisSeason, lastSeason } }: SeasonView, today: string) {
  const known = [...thisSeason, ...lastSeason].map(({ day }) => day).sort();
  if (known.length === 0) return null;
  const firstDay = `${known[0].slice(0, 7)}-01`;
  const lastKnown = known[known.length - 1];
  const sinceThen = daysBetween(lastKnown, today);
  // An old season ends with its last placement. A running one goes on until today.
  const lastDay = sinceThen > 0 && sinceThen < STILL_RUNNING_DAYS ? today : lastKnown;
  const days = Math.max(7, daysBetween(firstDay, lastDay));
  const toPoints = (season: { day: string; soFar: number }[]) => season.map(({ day, soFar }) => ({ at: daysBetween(firstDay, day), soFar }));
  return {
    label: `Students placed so far: ${thisSeason.at(-1)?.soFar ?? 0} this season${lastSeason.length > 0 ? `, ${lastSeason.at(-1)?.soFar} in all of last season` : ""}. The table has the numbers.`,
    thisSeason: toPoints(thisSeason),
    lastSeason: toPoints(lastSeason),
    days,
    today: daysBetween(firstDay, today),
    months: monthsOf(firstDay, days),
    firstDay,
  };
}

const MOST_MONTHS = 6;
function monthsOf(firstDay: string, days: number): { at: number; label: string }[] {
  const start = new Date(firstDay);
  const all = Array.from({ length: 36 }, (_, index) => new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1)))
    .map((month) => ({
      at: Math.round((month.getTime() - start.getTime()) / DAY_MS),
      label: month.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }),
    }))
    // A name at the very end would run out of the chart.
    .filter(({ at }) => at < days * 0.94);
  const every = Math.ceil(all.length / MOST_MONTHS);
  return all.filter((_, index) => index % every === 0);
}
