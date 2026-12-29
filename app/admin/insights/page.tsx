import type { Metadata } from "next";
import { KpiRow } from "@/app/admin/_components/today/KpiRow";
import { DashboardPage } from "@/app/admin/insights/_components/DashboardPage";
import { isWholeSeason, readFilter, withFilter } from "@/lib/insights/filterAddress";
import { OverviewCharts } from "@/app/admin/insights/_components/OverviewCharts";
import { OverviewTables } from "@/app/admin/insights/_components/OverviewTables";
import { asTodayKpis, percent, titleOf } from "@/app/admin/insights/_components/overviewWords";
import { ButtonLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { campusDay } from "@/lib/format/campusTime";
import { NO_GOALS } from "@/lib/schemas/goals";
import { getGoals } from "@/lib/services/goalService";
import { getInsights, type SeasonView } from "@/lib/services/insightsService";

export const metadata: Metadata = { title: "Dashboard" };

const PATH = "/admin/insights";

/** I1: how the season goes. `?as=table` shows the numbers of every chart. Spec: buildPlan.md section 8.6. */
export default async function DashboardOverviewPage({ searchParams }: PageProps<"/admin/insights">) {
  await requireRole("ADMIN");
  const params = await searchParams;
  const filter = readFilter(params);
  const isTable = params.as === "table";
  const [view, goals] = await Promise.all([getInsights("season", filter) as Promise<SeasonView>, getGoals()]);
  const { kpis, funnel, change } = view;
  const eligible = funnel.find(({ step }) => step === "SHORTLISTED")?.lost.count ?? 0;

  return (
    <DashboardPage
      path={PATH}
      title={titleOf(view)}
      filter={filter}
      season={view.season}
      seasons={view.seasons}
      people={view.people}
      actions={
        <ButtonLink href={withFilter(PATH, filter, { as: isTable ? undefined : "table" })} scroll={false}>
          {isTable ? "Show as charts" : "Show as tables"}
        </ButtonLink>
      }
    >
      {funnel[0].count > 0 && (
        <>
          <KpiRow
            kpis={asTodayKpis(kpis, eligible)}
            goals={isWholeSeason(filter) ? goals : NO_GOALS}
            notes={{
              placed: change?.before.share != null ? `${percent(change.before.share)} by this date last season` : undefined,
              daysToShortlist:
                kpis.daysToShortlist.jobs > 0
                  ? `Average of ${kpis.daysToShortlist.jobs} ${kpis.daysToShortlist.jobs === 1 ? "job" : "jobs"}`
                  : undefined,
              offersPer10Sent: kpis.offersPer10.sent > 0 ? `${kpis.offersPer10.offers} offers from ${kpis.offersPer10.sent} sent` : undefined,
            }}
          />
          {isTable ? <OverviewTables view={view} /> : <OverviewCharts view={view} today={campusDay(new Date())} />}
        </>
      )}
    </DashboardPage>
  );
}
