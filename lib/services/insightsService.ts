import { insightsRepository } from "@/lib/db/repositories/insightsRepository";
import { campusDay } from "@/lib/format/campusTime";
import {
  countByBranch, countFunnel, describeFunnel, firstAcceptances, furthestSteps, moveYears, trendOf, type BranchRow, type FunnelStep, type TrendDay,
} from "@/lib/insights/funnel";
import { seasonKpis, type SeasonKpis } from "@/lib/insights/kpis";
import { findLeftBehind, skillGap, STOPS, WHO_CAN_FIX, type LeftBehind, type Stop } from "@/lib/insights/leftBehind";
import { countPlacements, type PlacementFigures } from "@/lib/insights/placements";
import { countOutcomes, describeOutcomes, type OutcomeFigures } from "@/lib/insights/outcomes";
import type { SeasonEntry, SeasonRecords } from "@/lib/insights/records";
import { compareSeasons, type SeasonChange } from "@/lib/insights/seasonChange";
import { peopleIn, type People } from "@/lib/insights/share";
import { ADVICE_LIMITS, findSkillGaps, type SkillGap } from "@/lib/insights/skillGaps";
import type { InsightFilter, InsightView, Season } from "@/lib/schemas/insights";
import { chooseSeason, listSeasons, loadMarks, loadSeason, type SeasonChoice } from "@/lib/services/seasonService";
import { getSkills } from "@/lib/services/skillService";
import { labelIn } from "@/lib/skills";

export interface PersonView {
  id: string;
  name: string;
  email: string;
  branch: string | null;
}

export interface JobName {
  id: string;
  title: string;
  company: string;
}

/** On every view. Figures name student IDs, and `people` says who they are. */
export interface InsightBase {
  season: Season;
  seasons: SeasonChoice[];
  /** One sentence, written by code from the figures. */
  summary: string;
  people: PersonView[];
}

export interface SeasonView extends InsightBase, PlacementFigures {
  kpis: SeasonKpis;
  funnel: FunnelStep[];
  byBranch: BranchRow[];
  /** Null until there is an earlier season to compare with. */
  change: SeasonChange | null;
  /** The last season's days are moved to this one's year. */
  accepted: { thisSeason: TrendDay[]; lastSeason: Omit<TrendDay, "studentIds">[] };
}

export interface LeftBehindRow {
  studentId: string;
  /** For RANKED_BELOW: the result that came closest. */
  best: { job: JobName; group: string; score: number | null } | null;
  placesBehind: number | null;
}

export interface LeftBehindView extends InsightBase {
  neverShortlisted: SeasonKpis["neverShortlisted"];
  stops: (People & { stop: Stop; fixedBy: (typeof WHO_CAN_FIX)[Stop]; students: LeftBehindRow[] })[];
}

export interface SkillsView extends InsightBase {
  jobs: JobName[];
  skills: (SkillGap & { label: string })[];
  /** Skills that fewer jobs ask for than those shown. */
  leftOut: number;
  adviceLimits: typeof ADVICE_LIMITS;
}

export interface OutcomesView extends InsightBase, OutcomeFigures {
  jobs: JobName[];
  /** Who and which job each entry ID stands for. */
  entries: Pick<SeasonEntry, "id" | "studentId" | "jobId" | "stage" | "stoppedBy">[];
}

export type AnyInsightView = SeasonView | LeftBehindView | SkillsView | OutcomesView;

const VIEWS: Record<InsightView, (context: Context) => Promise<Omit<AnyInsightView, "season" | "seasons">>> = {
  season: seasonView,
  "left-behind": leftBehindView,
  skills: skillsView,
  outcomes: outcomesView,
};

interface Context {
  records: SeasonRecords;
  filter: InsightFilter;
  seasons: SeasonChoice[];
}

export async function getInsights(view: InsightView, filter: InsightFilter): Promise<AnyInsightView> {
  const seasons = await listSeasons();
  const season = filter.season ?? chooseSeason(seasons);
  const records = await loadSeason(season, filter);
  return { season, seasons, ...(await VIEWS[view]({ records, filter, seasons })) } as AnyInsightView;
}

const peopleOf = ({ students }: SeasonRecords, wanted: (id: string) => boolean = () => true): PersonView[] =>
  students.filter(({ id }) => wanted(id)).map(({ id, name, email, branch }) => ({ id, name, email, branch }));

const jobNames = ({ jobs }: SeasonRecords): JobName[] => jobs.map(({ id, title, company }) => ({ id, title, company }));

async function seasonView({ records, filter, seasons }: Context): Promise<Omit<SeasonView, "season" | "seasons">> {
  const today = campusDay(new Date());
  const earlier = await loadEarlier(records.season, filter, seasons);
  const steps = furthestSteps(records);
  const funnel = countFunnel(steps);
  return {
    summary: describeFunnel(funnel),
    kpis: seasonKpis(records),
    funnel,
    byBranch: countByBranch(records, steps),
    ...countPlacements(records),
    change: earlier && compareSeasons(records, earlier, today),
    accepted: {
      thisSeason: trendOf(firstAcceptances(records)),
      lastSeason: earlier ? trendOf(firstAcceptances(earlier), 1).map(({ day, count, soFar }) => ({ day, count, soFar })) : [],
    },
    people: peopleOf(records, (id) => steps.has(id)),
  };
}

/** The season before, with the same filters moved back by a year. */
async function loadEarlier(season: Season, filter: InsightFilter, seasons: SeasonChoice[]): Promise<SeasonRecords | null> {
  if (typeof season !== "number" || !seasons.some((one) => one.season === season - 1)) return null;
  const back = (day: string | undefined) => (day ? moveYears(day, -1) : undefined);
  return loadSeason(season - 1, { ...filter, from: back(filter.from), to: back(filter.to) });
}

async function leftBehindView({ records }: Context): Promise<Omit<LeftBehindView, "season" | "seasons">> {
  const found = findLeftBehind(records);
  const unclear = found.flatMap(({ stop, best }) => (stop === "SKILLS" && best ? [best] : []));
  const marksOf = await loadMarks(records, unclear);
  const jobOf = new Map(records.jobs.map((job) => [job.id, job]));
  const settle = ({ stop, best }: LeftBehind): Stop => {
    if (stop !== "SKILLS") return stop;
    return best && skillGap(jobOf.get(best.jobId)?.items ?? [], marksOf(best)) === "LISTED" ? "ONLY_LISTED" : "SKILL_MISSING";
  };
  const byStop = Map.groupBy(found, settle);
  const isLeft = new Set(found.map(({ studentId }) => studentId));
  const second = byStop.get("RANKED_BELOW")?.length ?? 0;
  return {
    summary: describeLeftBehind(found.length, second + (byStop.get("NEEDS_LOOK")?.length ?? 0)),
    neverShortlisted: seasonKpis(records).neverShortlisted,
    stops: STOPS.map((stop) => {
      const all = byStop.get(stop) ?? [];
      return { stop, fixedBy: WHO_CAN_FIX[stop], ...peopleIn(all.map(({ studentId }) => studentId)), students: all.map((one) => toLeftBehindRow(one, jobOf)) };
    }),
    people: peopleOf(records, (id) => isLeft.has(id)),
  };
}

function toLeftBehindRow({ studentId, best, placesBehind }: LeftBehind, jobOf: ReadonlyMap<string, SeasonRecords["jobs"][number]>): LeftBehindRow {
  const job = best && jobOf.get(best.jobId);
  if (!best || !job) return { studentId, best: null, placesBehind };
  const { id, title, company, usesAi } = job;
  // Without AI, code misses too much for a number to mean anything.
  const score = usesAi && best.score !== null ? Math.round(best.score) : null;
  return { studentId, best: { job: { id, title, company }, group: best.group, score }, placesBehind };
}

function describeLeftBehind(all: number, secondLook: number): string {
  if (all === 0) return "Every student is on a shortlist.";
  const start = all === 1 ? "1 student has never been shortlisted." : `${all} students have never been shortlisted.`;
  return secondLook === 0 ? start : `${start} ${secondLook} of them ${secondLook === 1 ? "needs" : "need"} only a second look.`;
}

async function skillsView({ records }: Context): Promise<Omit<SkillsView, "season" | "seasons">> {
  const [uses, known] = await Promise.all([insightsRepository.listSkills(records.students.map(({ id }) => id)), getSkills()]);
  const labelOf = labelIn(known);
  const { gaps, leftOut } = findSkillGaps(records, uses);
  const skills = gaps.map((gap) => ({ ...gap, label: labelOf(gap.skill) }));
  return {
    summary: describeSkills(skills, records.jobs.length),
    jobs: jobNames(records),
    skills,
    leftOut,
    adviceLimits: ADVICE_LIMITS,
    people: peopleOf({ ...records, students: records.students.filter(({ isCounted }) => isCounted) }),
  };
}

/** The widest gap is where the most jobs meet the fewest students. */
function describeSkills(skills: SkillsView["skills"], jobs: number): string {
  if (skills.length === 0) return "No job of this season asks for a named skill yet.";
  const open = skills.filter(({ advice }) => advice === "RESUME_HELP" || advice === "TRAINING");
  if (open.length === 0) return "No wide skill gap found.";
  const width = ({ jobs: { count }, withProof: { share } }: SkillGap) => count * (1 - (share ?? 0));
  const { label, jobs: asking, withProof } = open.reduce((widest, one) => (width(one) > width(widest) ? one : widest));
  return `${label} is the widest gap: ${asking.count} of ${jobs} jobs ask for it, ${Math.round((withProof.share ?? 0) * 100)}% of students show it.`;
}

async function outcomesView({ records }: Context): Promise<Omit<OutcomesView, "season" | "seasons">> {
  const figures = countOutcomes(records);
  const isSent = new Set(figures.sent.entryIds);
  const sent = records.entries.filter(({ id }) => isSent.has(id));
  const involved = new Set(sent.map(({ studentId }) => studentId));
  return {
    summary: describeOutcomes(figures),
    ...figures,
    jobs: jobNames(records),
    entries: sent.map(({ id, studentId, jobId, stage, stoppedBy }) => ({ id, studentId, jobId, stage, stoppedBy })),
    people: peopleOf(records, (id) => involved.has(id)),
  };
}
