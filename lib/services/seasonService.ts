import {
  insightsRepository, isInBranch, keyOf, type ChecklistPart, type NewestRun, type ResultKey, type StudentRecord,
} from "@/lib/db/repositories/insightsRepository";
import { placementRepository } from "@/lib/db/repositories/placementRepository";
import { SMALLEST_SHARE } from "@/lib/insights/share";
import type { SeasonJob, SeasonRecords, SeasonResult, SeasonStudent } from "@/lib/insights/records";
import { UNKNOWN_SEASON, type InsightFilter, type Season } from "@/lib/schemas/insights";
import type { Job } from "@/lib/schemas/job";
import type { Placement } from "@/lib/schemas/placement";
import type { ItemMark } from "@/lib/schemas/runResult";

export interface SeasonChoice {
  season: Season;
  students: number;
}

/** The newest season with enough students, so that one wrong year of graduation doesn't open an empty page. */
export function chooseSeason(seasons: readonly SeasonChoice[]): Season {
  const known = seasons.filter(({ season }) => season !== UNKNOWN_SEASON);
  const largest = known.toSorted((a, b) => b.students - a.students)[0];
  return (known.find(({ students }) => students >= SMALLEST_SHARE) ?? largest)?.season ?? UNKNOWN_SEASON;
}

export const listSeasons = (): Promise<SeasonChoice[]> => insightsRepository.listSeasons();

/** By ID. */
export const listCompanyNames = (): Promise<Map<string, string>> => insightsRepository.listCompanyNames();

/** Everything about one season that the filter lets through. The number of queries doesn't grow with students or jobs. */
export async function loadSeason(season: Season, filter: InsightFilter): Promise<SeasonRecords> {
  const [everyone, jobs, companies] = await Promise.all([
    insightsRepository.listStudents(season),
    insightsRepository.listJobs(filter),
    insightsRepository.listCompanyNames(),
  ]);
  const ids = everyone.map(({ id }) => id);
  const runs = await insightsRepository.listNewestRuns(jobs.map(({ _id }) => _id));
  const runOf = new Map(runs.map((run) => [run.jobId, run]));
  const [results, entries, placedByHand, checklists] = await Promise.all([
    insightsRepository.listResults(runs.map(({ id }) => id), ids),
    insightsRepository.listEntries(ids),
    placementRepository.list(ids),
    insightsRepository.listChecklists(jobs.map((job) => ({ jobId: job._id, version: runOf.get(job._id)?.checklistVersion ?? job.checklistVersion }))),
  ]);

  const jobOfRun = new Map(runs.map(({ id, jobId }) => [id, jobId]));
  const ownResults = results.map(({ runId, ...result }): SeasonResult => ({ ...result, jobId: jobOfRun.get(runId) ?? "" }));
  const checklistOf = new Map(checklists.map((checklist) => [checklist.jobId, checklist]));
  const active = new Set([...ownResults, ...entries].map(({ jobId }) => jobId));
  const ownJobs = jobs.filter(({ _id }) => isOfSeason(checklistOf.get(_id), season, active.has(_id)));

  const placed = new Set([...entries.filter(({ stage }) => stage === "ACCEPTED"), ...placedByHand].map(({ studentId }) => studentId));
  // These have no job in Prism, so they can't answer a question about certain jobs.
  const isAboutJobs = Boolean(filter.role || filter.company || filter.from || filter.to);
  const byHand = new Map(isAboutJobs ? [] : placedByHand.map((placement) => [placement.studentId, placement]));
  const students = everyone.filter(({ branch }) => isInBranch(branch, filter.branch)).map((student) => toStudent(student, placed, byHand.get(student.id)));
  const jobIds = new Set(ownJobs.map(({ _id }) => _id));
  const studentIds = new Set(students.map(({ id }) => id));
  const isShown = ({ jobId, studentId }: { jobId: string; studentId: string }) => jobIds.has(jobId) && studentIds.has(studentId);
  return {
    season,
    students,
    jobs: ownJobs.map((job) => toJob(job, companies, runOf.get(job._id), checklistOf.get(job._id))),
    results: ownResults.filter(isShown),
    entries: entries.filter(isShown).map(({ _id: id, jobId, studentId, stage, stoppedBy, stageDates, sentGroup, lakhs, createdAt }) => ({
      id, jobId, studentId, stage, stoppedBy, stageDates, sentGroup, lakhs, createdAt,
    })),
  };
}

/** A job that names its years belongs to those. Any other belongs to the season of the students it met. */
function isOfSeason(checklist: ChecklistPart | undefined, season: Season, hasStudents: boolean): boolean {
  const years = checklist?.rules.find((rule) => rule.type === "BATCH");
  return years && typeof season === "number" ? years.anyOf.includes(season) : hasStudents;
}

const toStudent = ({ isAvailable, ...student }: StudentRecord, placed: ReadonlySet<string>, byHand: Placement | undefined): SeasonStudent => ({
  ...student, isCounted: isAvailable || placed.has(student.id), ...(byHand && { placedByHandOn: byHand.placedOn, foundOutside: { company: byHand.company, lakhs: byHand.lakhs } }),
});

const toJob = (job: Job, companies: ReadonlyMap<string, string>, run: NewestRun | undefined, checklist: ChecklistPart | undefined): SeasonJob => ({
  id: job._id, title: job.title, companyId: job.companyId, company: companies.get(job.companyId) ?? "", role: job.role, createdAt: job.createdAt,
  runId: run?.id ?? null, usesAi: run?.usesAi ?? false, items: checklist?.items ?? [],
});

/** Gives the marks of any of these results. A result of a job without a finished run has none. */
export async function loadMarks(
  { jobs }: Pick<SeasonRecords, "jobs">,
  results: readonly { jobId: string; studentId: string }[],
): Promise<(result: { jobId: string; studentId: string }) => ItemMark[]> {
  const runOf = new Map(jobs.map(({ id, runId }) => [id, runId]));
  const keys = results.flatMap(({ jobId, studentId }): ResultKey[] => {
    const runId = runOf.get(jobId);
    return runId ? [{ runId, studentId }] : [];
  });
  const marks = await insightsRepository.findMarks(keys);
  return ({ jobId, studentId }) => marks.get(keyOf({ runId: runOf.get(jobId) ?? "", studentId })) ?? [];
}
