import type { ReactNode } from "react";
import { withFilter } from "@/lib/insights/filterAddress";
import { PeopleProvider } from "@/app/admin/insights/_components/PeoplePanel";
import { SeasonFilters } from "@/app/admin/insights/_components/SeasonFilters";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/layout/Tabs";
import type { InsightFilter, Season } from "@/lib/schemas/insights";
import type { PersonView } from "@/lib/services/insightsService";
import { listCompanyNames, type SeasonChoice } from "@/lib/services/seasonService";

const PAGES = [
  { path: "/admin/insights", label: "Overview" },
  { path: "/admin/insights/left-behind", label: "Not placed yet" },
  { path: "/admin/insights/skills", label: "Skills" },
  { path: "/admin/insights/outcomes", label: "Outcomes" },
  { path: "/admin/insights/explore", label: "Explore" },
];

interface DashboardPageProps {
  path: string;
  /** The answer of the page, as a sentence. */
  title: string;
  summary?: ReactNode;
  actions?: ReactNode;
  filter: InsightFilter;
  season: Season;
  seasons: SeasonChoice[];
  people: PersonView[];
  children: ReactNode;
}

/** Around each page of the Dashboard: the answer, the five pages, and one filter that they share. */
export async function DashboardPage({ path, title, summary, actions, filter, season, seasons, people, children }: DashboardPageProps) {
  const companies = await listCompanyNames();
  return (
    <PeopleProvider people={people.map(({ id, name, email, branch }) => [id, name, email, branch])} filter={{ ...filter, season }}>
      <PageHeader title={title} summary={summary} actions={actions} />
      <Tabs
        label="Dashboard"
        current={withFilter(path, filter)}
        tabs={PAGES.map((page) => ({ href: withFilter(page.path, filter), label: page.label }))}
      />
      <SeasonFilters
        filter={filter}
        season={season}
        seasons={seasons}
        companies={[...companies].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))}
      />
      {children}
    </PeopleProvider>
  );
}
