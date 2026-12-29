import type { Metadata } from "next";
import { FirstSteps } from "@/app/admin/_components/today/FirstSteps";
import { GoalsForm } from "@/app/admin/_components/today/GoalsForm";
import { KpiRow } from "@/app/admin/_components/today/KpiRow";
import { OpenJobs } from "@/app/admin/_components/today/OpenJobs";
import { TodoList } from "@/app/admin/_components/today/TodoList";
import { PageHeader } from "@/components/layout/PageHeader";
import { ButtonLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { UNKNOWN_SEASON } from "@/lib/schemas/insights";
import { getToday } from "@/lib/services/todayService";

export const metadata: Metadata = { title: "Today" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

/** O0: what needs the placement team now, then how the placements go. `?goals=` opens the goals. Spec: buildPlan.md section 8. */
export default async function TodayPage({ searchParams }: PageProps<"/admin">) {
  await requireRole("ADMIN");
  const now = new Date();
  const isEditingGoals = (await searchParams).goals !== undefined;
  const { setup, students, season, withoutYear, kpis, goals, todo, openJobs } = await getToday(now);
  if (!kpis) {
    return (
      <>
        <PageHeader title="Three steps to the first matches" />
        <FirstSteps setup={setup} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={todo.length === 0 ? "Nothing is waiting for you" : `${todo.length} ${todo.length === 1 ? "thing needs" : "things need"} you`}
      />
      {todo.length > 0 && <TodoList todo={todo} now={now} />}
      <section aria-labelledby="season" className="mt-12">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div>
            <h2 id="season">
              {kpis.placed.value} of {kpis.placed.of} students are placed
            </h2>
            <p className="text-small text-soft">
              {season !== UNKNOWN_SEASON && `${season} season. `}
              {students} are available now
              {withoutYear > 0 && `. ${withoutYear} gave no year of graduation, so they are not in these numbers`}
            </p>
          </div>
          {!isEditingGoals && (
            <ButtonLink href="/admin?goals=" scroll={false}>
              {Object.values(goals).some((goal) => goal !== null) ? "Change goals" : "Set goals"}
            </ButtonLink>
          )}
        </div>
        {isEditingGoals && <GoalsForm goals={goals} />}
        <KpiRow kpis={kpis} goals={goals} />
      </section>
      {openJobs.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-2">Open jobs</h2>
          <OpenJobs jobs={openJobs} now={now} />
        </section>
      )}
    </>
  );
}
