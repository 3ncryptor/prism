import type { Metadata } from "next";
import { DashboardPage } from "@/app/admin/insights/_components/DashboardPage";
import { readFilter, withFilter } from "@/lib/insights/filterAddress";
import { ExploreTable } from "@/app/admin/insights/explore/_components/ExploreTable";
import { QuestionForm } from "@/app/admin/insights/explore/_components/QuestionForm";
import { readQuestion, sayQuestion, toParams } from "@/lib/insights/questionWords";
import { SavedViews } from "@/app/admin/insights/explore/_components/SavedViews";
import { DownloadLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { explore, listViews, type ExploreTable as ExploreTableView } from "@/lib/services/exploreService";
import { listSeasons } from "@/lib/services/seasonService";

export const metadata: Metadata = { title: "Explore" };

const PATH = "/admin/insights/explore";
const MOST_NAME = 60;

/** I5: any table from three choices. The question is in the address. Spec: buildPlan.md section 8.6. */
export default async function ExplorePage({ searchParams }: PageProps<"/admin/insights/explore">) {
  const { user } = await requireRole("ADMIN");
  const params = await searchParams;
  const filter = readFilter(params);
  const question = readQuestion(params, filter);
  const [answer, views, seasons] = await Promise.all([explore(question), listViews(user.id), listSeasons()]);
  const table = answer as ExploreTableView;
  const title = sayQuestion(question);

  return (
    <DashboardPage
      path={PATH}
      title={title}
      filter={filter}
      season={table.season}
      seasons={seasons}
      people={[]}
      actions={<DownloadLink href={withFilter("/api/admin/insights/query/export", filter, toParams(question))}>Export CSV</DownloadLink>}
    >
      <QuestionForm question={question} filter={filter} />
      <SavedViews
        question={question}
        suggested={title.slice(0, MOST_NAME)}
        views={views.map(({ id, name, question: saved }) => {
          const { season, branch, role, company, from, to } = saved;
          return { id, name, href: withFilter(PATH, { season, branch, role, company, from, to }, toParams(saved)) };
        })}
      />
      <div className="mt-6">
        {table.rows.length > 0 ? <ExploreTable table={table} question={question} /> : <p className="text-soft">Nothing to count in this view yet.</p>}
      </div>
    </DashboardPage>
  );
}
