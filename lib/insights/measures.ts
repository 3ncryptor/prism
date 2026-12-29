import { cgpaBand } from "@/lib/insights/bands";
import { furthestSteps, isAtLeast, type Step } from "@/lib/insights/funnel";
import { sentGroupOf } from "@/lib/insights/outcomes";
import { countedStudents, UNKNOWN, type SeasonEntry, type SeasonJob, type SeasonRecords, type SeasonStudent } from "@/lib/insights/records";
import type { StudentSkill } from "@/lib/insights/skillGaps";
import { campusDay } from "@/lib/format/campusTime";
import { hasReached, STAGES, stageRank, type Stage } from "@/lib/schemas/shortlist";

/**
 * Everything that Explore can count, show and split by (I5). A question is a choice from these lists.
 * Nothing a person writes reaches a database query.
 */
export const MEASURES = ["STUDENTS", "RESULTS", "ENTRIES", "OFFERS"] as const;
export type Measure = (typeof MEASURES)[number];

export const SPLITS = ["BRANCH", "CGPA", "ROLE", "COMPANY", "JOB", "GROUP", "SKILL", "STAGE", "REASON", "MONTH"] as const;
export type Split = (typeof SPLITS)[number];

export const SHOWS = ["ALL", "RESUME_READY", "ELIGIBLE", "SHORTLISTED", "INTERVIEWED", "PLACED", "GOOD_MATCH", "SENT", "OFFER", "ACCEPTED"] as const;
/** ALL is a plain count. Any other shows how many of the total that is true of. */
export type Show = (typeof SHOWS)[number];

const JOB_SPLITS = ["BRANCH", "CGPA", "ROLE", "COMPANY", "JOB", "GROUP", "SKILL", "MONTH"] as const;

/** ROLE is the role of the resumes for students, and the role of the job for everything else. */
export const ALLOWED: Record<Measure, { shows: readonly Show[]; splits: readonly Split[] }> = {
  STUDENTS: { shows: ["ALL", "RESUME_READY", "ELIGIBLE", "SHORTLISTED", "INTERVIEWED", "PLACED"], splits: ["BRANCH", "CGPA", "ROLE", "SKILL", "STAGE"] },
  RESULTS: { shows: ["ALL", "GOOD_MATCH"], splits: JOB_SPLITS },
  ENTRIES: { shows: ["ALL", "SENT", "INTERVIEWED", "OFFER", "ACCEPTED"], splits: [...JOB_SPLITS, "STAGE", "REASON"] },
  OFFERS: { shows: ["ALL", "ACCEPTED"], splits: [...JOB_SPLITS, "STAGE"] },
};

/** Not in any part, such as a student without a proven skill. */
export const NONE = "NONE";

/** One counted thing: a student, a job result, a shortlist entry or an offer. */
export interface Counted {
  studentId: string;
  /** The parts it belongs to. ROLE of a student and SKILL can have several. */
  parts: Partial<Record<Split, string[]>>;
  isMatch: boolean;
}

export function listCounted(measure: Measure, show: Show, records: SeasonRecords, skills: readonly StudentSkill[]): Counted[] {
  const used = Map.groupBy(skills.filter(({ use }) => use === "USED"), ({ studentId }) => studentId);
  const skillsOf = (id: string) => orNone((used.get(id) ?? []).map(({ skill }) => skill));
  if (measure === "STUDENTS") return listStudents(show, records, skillsOf);

  const studentOf = new Map(records.students.map((student) => [student.id, student]));
  const jobOf = new Map(records.jobs.map((job) => [job.id, job]));
  const withJob = <T extends { studentId: string; jobId: string }>(all: readonly T[], read: (one: T, job: SeasonJob) => { parts: Counted["parts"]; isMatch: boolean }) =>
    all.flatMap((one): Counted[] => {
      const student = studentOf.get(one.studentId);
      const job = jobOf.get(one.jobId);
      if (!student || !job) return [];
      const { parts, isMatch } = read(one, job);
      const common = { ...factsOf(student), SKILL: skillsOf(student.id), ROLE: [job.role], COMPANY: [job.companyId], JOB: [job.id] };
      return [{ studentId: student.id, parts: { ...common, ...parts }, isMatch }];
    });

  if (measure === "RESULTS") {
    // The KPI "Good matches" is a share of the students who are eligible.
    const results = show === "GOOD_MATCH" ? records.results.filter(({ group }) => group !== "NOT_ELIGIBLE") : records.results;
    return withJob(results, ({ group }, job) => ({
      parts: { GROUP: [group], MONTH: [monthOf(job.createdAt)] },
      isMatch: show === "ALL" || group === "STRONG" || group === "GOOD",
    }));
  }
  const isOffer = measure === "OFFERS";
  return withJob(entriesFor(measure, show, records.entries), (entry) => ({
    parts: {
      GROUP: [sentGroupOf(entry)], STAGE: [entry.stage ?? "NOT_SENT"], REASON: [entry.stoppedBy ?? NONE],
      MONTH: [monthOf(isOffer ? (entry.stageDates.OFFER ?? entry.stageDates.ACCEPTED) : entry.stageDates.SENT)],
    },
    isMatch: show === "ALL" || hasReached(entry, show as Stage),
  }));
}

/** Interviews and offers are a share of what was sent, as in the KPI "Offers per 10 sent". */
function entriesFor(measure: Measure, show: Show, entries: readonly SeasonEntry[]): readonly SeasonEntry[] {
  if (measure === "OFFERS") return entries.filter((entry) => hasReached(entry, "OFFER"));
  return show === "ALL" || show === "SENT" ? entries : entries.filter((entry) => hasReached(entry, "SENT"));
}

function listStudents(show: Show, records: SeasonRecords, skillsOf: (id: string) => string[]): Counted[] {
  const steps = furthestSteps(records);
  const entriesOf = Map.groupBy(records.entries, ({ studentId }) => studentId);
  return countedStudents(records).map((student) => {
    const { id, roles } = student;
    return {
      studentId: id,
      parts: { ...factsOf(student), ROLE: orNone(roles), SKILL: skillsOf(id), STAGE: [furthestStage(entriesOf.get(id) ?? [])] },
      isMatch: show === "ALL" || isAtLeast(steps.get(id) ?? "STUDENTS", show as Step),
    };
  });
}

function furthestStage(entries: readonly SeasonEntry[]): string {
  if (entries.length === 0) return "NOT_LISTED";
  const rank = Math.max(...entries.map(({ stage }) => stageRank(stage)));
  return rank < 0 ? "NOT_SENT" : STAGES[rank];
}

const factsOf = ({ branch, cgpa }: SeasonStudent) => ({ BRANCH: [branch ?? UNKNOWN], CGPA: [cgpa === null ? UNKNOWN : cgpaBand(cgpa)] });
const orNone = (values: string[]): string[] => (values.length > 0 ? values : [NONE]);
const monthOf = (moment: Date | undefined): string => (moment ? campusDay(moment).slice(0, 7) : NONE);
