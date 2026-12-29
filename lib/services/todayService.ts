import { companyRepository } from "@/lib/db/repositories/companyRepository";
import { insightsRepository } from "@/lib/db/repositories/insightsRepository";
import { placementRepository } from "@/lib/db/repositories/placementRepository";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { runResultRepository } from "@/lib/db/repositories/runResultRepository";
import { runUpdateRepository } from "@/lib/db/repositories/runUpdateRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { studentStandingRepository } from "@/lib/db/repositories/studentStandingRepository";
import { campusMonthStart } from "@/lib/format/campusTime";
import type { Goals } from "@/lib/schemas/goals";
import { UNKNOWN_SEASON, type Season } from "@/lib/schemas/insights";
import { ACTIVE_STATUSES, type Run } from "@/lib/schemas/run";
import { getGoals } from "@/lib/services/goalService";
import { listJobs, type JobRecords } from "@/lib/services/jobService";
import { getRun, type RunView } from "@/lib/services/runService";
import { chooseSeason, listSeasons } from "@/lib/services/seasonService";
import { findUnsettled } from "@/lib/services/settlementService";
import { toOpenJob, type JobFacts, type OpenJob } from "@/lib/today/jobs";
import { findKpis, type CountedEntry, type TodayKpis } from "@/lib/today/kpis";
import { findTodos, type Todo } from "@/lib/today/todo";

export interface TodayView {
  /** The three first steps. Until all are done there are no numbers to show. */
  setup: { hasCompany: boolean; hasJob: boolean; hasStudents: boolean };
  students: number;
  jobs: number;
  /** Of this season only, as on the Dashboard. */
  kpis: TodayKpis | null;
  season: Season;
  /** Students who gave no year of graduation, when that keeps them out of the numbers. */
  withoutYear: number;
  goals: Goals;
  todo: Todo[];
  /** The one that waits longest first. */
  openJobs: OpenJob[];
}

/** What needs the officer now, and how the placements go. */
export async function getToday(now = new Date()): Promise<TodayView> {
  const [records, companies, hasStudents, available, entries, placedByHand, goals, seasons] = await Promise.all([
    listJobs(),
    companyRepository.list(),
    studentStandingRepository.hasStudents(),
    studentStandingRepository.listAvailable(),
    shortlistRepository.listCounted(),
    placementRepository.list(),
    getGoals(),
    listSeasons(),
  ]);
  const season = chooseSeason(seasons);
  const ofSeason = new Set(await insightsRepository.listStudentIds(season));
  const runs = await findRuns(records);
  const companyOf = new Map(companies.map(({ _id, name }) => [_id, name]));
  const [facts, everEligible] = await Promise.all([
    findJobFacts(records, runs, companyOf, entries),
    runResultRepository.listEligible([...runs.done.values()].map(({ _id }) => _id)),
  ]);

  const setup = { hasCompany: companies.length > 0, hasJob: records.length > 0, hasStudents };
  const jobs = records.map(({ job }) => ({ id: job._id, createdAt: job.createdAt }));
  const isSetUp = Object.values(setup).every(Boolean);
  return {
    setup,
    students: available.length,
    jobs: records.length,
    kpis: isSetUp ? findKpis(
          {
            available: available.filter(({ id }) => ofSeason.has(id)),
            entries: entries.filter(({ studentId }) => ofSeason.has(studentId)),
            placedByHand: placedByHand.filter(({ studentId }) => ofSeason.has(studentId)),
            jobs,
            everEligible: new Set(everEligible),
          },
          now,
          campusMonthStart(now),
        )
      : null,
    season,
    withoutYear: season === UNKNOWN_SEASON ? 0 : (seasons.find((one) => one.season === UNKNOWN_SEASON)?.students ?? 0),
    goals,
    todo: findTodos(facts, available.filter(({ hasResume }) => !hasResume), now),
    openJobs: facts
      .filter(({ records: { job } }) => job.isOpen)
      .map(toOpenJob)
      .sort((a, b) => a.waitingSince.getTime() - b.waitingSince.getTime()),
  };
}

interface JobRuns {
  newest: Map<string, Run>;
  done: Map<string, Run>;
}

async function findRuns(records: JobRecords[]): Promise<JobRuns> {
  const jobIds = records.map(({ job }) => job._id);
  const [newest, done] = await Promise.all([runRepository.findNewest(jobIds), runRepository.findNewest(jobIds, ["DONE"])]);
  const byJob = (runs: Run[]) => new Map(runs.map((run) => [run.jobId, run]));
  return { newest: byJob(newest), done: byJob(done) };
}

async function findJobFacts(records: JobRecords[], runs: JobRuns, companyOf: Map<string, string>, entries: CountedEntry[]): Promise<JobFacts[]> {
  const openIds = new Set(records.filter(({ job }) => job.isOpen).map(({ job }) => job._id));
  const isActive = ({ status }: Run) => (ACTIVE_STATUSES as readonly string[]).includes(status);
  const [unsettled, waiting, active] = await Promise.all([
    findUnsettled([...runs.done.values()].filter(({ jobId }) => openIds.has(jobId))),
    findWaiting(),
    // Few at a time. Asking also starts a run again whose time has come.
    Promise.all([...runs.newest.values()].filter(isActive).map(async ({ _id }) => ({ view: await getRun(_id), groups: await runResultRepository.countGroups(_id) }))),
  ]);
  const entriesOf = Map.groupBy(entries, ({ jobId }) => jobId);
  const activeOf = new Map(active.map((run) => [run.view.jobId, run]));
  return records.map((record) => {
    const { job } = record;
    const doneRun = runs.done.get(job._id) ?? null;
    const atWork = activeOf.get(job._id);
    const newestRun = runs.newest.get(job._id) ?? null;
    const isAtWork = atWork !== undefined && atWork.view.stage !== "DONE" && atWork.view.stage !== "FAILED";
    const activeRun = isAtWork ? atWork.view : null;
    return {
      records: record,
      company: companyOf.get(job.companyId) ?? "",
      newestRun: newestRun && atWork?.view.stage === "FAILED" ? asFailed(newestRun, atWork.view) : newestRun,
      activeRun,
      doneRun,
      groups: activeRun ? (atWork?.groups ?? {}) : (doneRun?.groups ?? {}),
      unsettled: (doneRun && unsettled.get(doneRun._id)) ?? [],
      waiting: waiting.get(job._id) ?? null,
      entries: entriesOf.get(job._id) ?? [],
    };
  });
}

/** Asking found that its work had stopped. */
const asFailed = (run: Run, { error }: RunView): Run => ({ ...run, status: "FAILED", error: { code: "STOPPED", message: error ?? "" } });

/** By job. Results wait only beside the published run, which need not be the newest. */
async function findWaiting(): Promise<Map<string, NonNullable<JobFacts["waiting"]>>> {
  const counts = await runUpdateRepository.countByRun();
  const runs = new Map((await runRepository.findDone(counts.map(({ runId }) => runId))).map((run) => [run._id, run]));
  return new Map(
    counts.flatMap((count) => {
      const run = runs.get(count.runId);
      return run?.isPublished ? [[run.jobId, count] as const] : [];
    }),
  );
}
