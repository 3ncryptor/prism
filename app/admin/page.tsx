import type { Metadata } from "next";
import { FirstSteps } from "@/app/admin/_components/today/FirstSteps";
import { KpiRow } from "@/app/admin/_components/today/KpiRow";
import { OpenJobs } from "@/app/admin/_components/today/OpenJobs";
import { TodoList } from "@/app/admin/_components/today/TodoList";
import { PageHeader } from "@/components/layout/PageHeader";
import { requireRole } from "@/lib/auth/guard";
import { getToday } from "@/lib/services/todayService";

export const metadata: Metadata = { title: "Today" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

/** O0: what needs the placement team now, then how the placements go. Spec: buildPlan.md section 8. */
export default async function TodayPage() {
  await requireRole("ADMIN");
  const now = new Date();
  const { setup, students, kpis, todo, openJobs } = await getToday(now);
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
      <PageHeader title={todo.length === 0 ? "Nothing is waiting for you" : `${todo.length} ${todo.length === 1 ? "thing needs" : "things need"} you`} />
      {todo.length > 0 && <TodoList todo={todo} now={now} />}
      <section aria-labelledby="season" className="mt-11">
        <h2 id="season">
          {kpis.placed.value} of {kpis.placed.of} students are placed
        </h2>
        <p className="text-small text-soft">{students} are available now</p>
        <KpiRow kpis={kpis} />
      </section>
      {openJobs.length > 0 && (
        <section className="mt-11">
          <h2 className="mb-2">Open jobs</h2>
          <OpenJobs jobs={openJobs} now={now} />
        </section>
      )}
    </>
  );
}
