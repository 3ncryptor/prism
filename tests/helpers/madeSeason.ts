import type { ChecklistItem } from "@/lib/schemas/checklist";
import type { ResumeRole } from "@/lib/schemas/resume";
import type { Group } from "@/lib/schemas/run";
import type { ItemMark } from "@/lib/schemas/runResult";
import type { Stage, StopReason } from "@/lib/schemas/shortlist";
import type { SeasonEntry, SeasonRecords } from "@/lib/insights/records";
import made2027 from "@/ai/evals/data/made/seasons/season-2027.json";
import made2028 from "@/ai/evals/data/made/seasons/season-2028.json";

/** The two made-up seasons with planted causes (ai/evals/made/seasons.py), in the shape Prism stores. */
export type MadeSeason = typeof made2027 | typeof made2028;
export const MADE = { 2027: made2027, 2028: made2028 };

/** The generator's days are a year late: the 2028 season runs from August 2026. */
export const madeDay = (day: string): Date => new Date(`${Number(day.slice(0, 4)) - 1}${day.slice(4)}T12:00:00+05:30`);

const SKILL_NAMES: Record<string, string> = { "LLM apps": "llm applications" };
export const skillName = (made: string): string => SKILL_NAMES[made] ?? made.toLowerCase();

type MadeJob = MadeSeason["jobs"][number];
export const itemsOf = ({ coreSkills, otherSkills }: MadeJob): ChecklistItem[] =>
  [...coreSkills.map((skill) => ({ skill, core: true })), ...otherSkills.map((skill) => ({ skill, core: false }))].map(({ skill, core }) => ({
    id: skillName(skill).replace(/\W/g, "-"), kind: core ? "MUST" : "NICE", core, text: skill, skills: [skillName(skill)], anyOf: false,
    acceptEquivalents: [], check: "NAMED_SKILL", jdQuote: null,
  }));

export type MadeStudent = MadeSeason["students"][number];
export function marksOf(items: ChecklistItem[], { skills }: MadeStudent): ItemMark[] {
  const useOf = new Map(Object.entries(skills).map(([skill, use]) => [skillName(skill), use]));
  return items.map(({ id, skills: [skill] }) => {
    const use = useOf.get(skill);
    const answer = use === "USED" ? "b" : use === "LISTED" ? "d" : "e";
    return {
      itemId: id, mark: { b: 0.8, d: 0.35, e: 0 }[answer], chances: { a: 0, b: 0, c: 0, d: 0, e: 0, [answer]: 1 },
      basis: "AI", clear: true, proofItemId: null,
    };
  });
}

export const groupOf = (made: string): Group => (made === "NEEDS_A_LOOK" ? "NEEDS_LOOK" : (made as Group));

/** Every result of a job, also of students a cutoff shut out. */
export const resultsOf = ({ results }: MadeSeason) =>
  results.flatMap(({ jobId, rows, notEligible }) => [
    ...(rows as [string, string, number][]).map(([studentId, group, score], index) => ({ jobId, studentId, group: groupOf(group), score, position: index + 1 })),
    ...notEligible.map((studentId) => ({ jobId, studentId, group: "NOT_ELIGIBLE" as const, score: null, position: null })),
  ]);

export const entriesOf = ({ shortlists }: MadeSeason): SeasonEntry[] =>
  shortlists.map((row) => {
    const { interviewedOn, offerOn } = row as { interviewedOn: string | null; offerOn: string | null };
    const stage = row.stage as Stage;
    return {
      id: `${row.jobId}-${row.studentId}`, jobId: row.jobId, studentId: row.studentId, stage, sentGroup: groupOf(row.group), lakhs: null,
      stoppedBy: row.reasonRecorded ? (row.stoppedBy as StopReason) : null, createdAt: madeDay(row.sentOn),
      stageDates: {
        SENT: madeDay(row.sentOn),
        ...(interviewedOn && { INTERVIEWED: madeDay(interviewedOn) }),
        ...(offerOn && { OFFER: madeDay(offerOn) }),
        ...(offerOn && stage === "ACCEPTED" && { ACCEPTED: madeDay(offerOn) }),
      },
    };
  });

export function recordsOf(made: MadeSeason): SeasonRecords {
  const companies = new Map(made.companies.map(({ id, name }) => [id, name]));
  return {
    season: made.season,
    students: made.students.map(({ id, name, email, branch, cgpa, resumeReadyOn }) => ({
      id, name, email, branch, cgpa, roles: resumeReadyOn ? ["SDE"] : [], isCounted: true,
    })),
    jobs: made.jobs.map((job) => ({
      id: job.id, title: job.title, companyId: job.companyId, company: companies.get(job.companyId) ?? "", role: job.role as ResumeRole,
      createdAt: madeDay(job.uploadedOn), runId: `run-${job.id}`, usesAi: true, items: itemsOf(job),
    })),
    results: resultsOf(made),
    entries: entriesOf(made),
  };
}
