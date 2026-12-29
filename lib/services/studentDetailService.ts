import { checklistRepository } from "@/lib/db/repositories/checklistRepository";
import { companyRepository } from "@/lib/db/repositories/companyRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { placementRepository } from "@/lib/db/repositories/placementRepository";
import { resumeRepository } from "@/lib/db/repositories/resumeRepository";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { runResultRepository } from "@/lib/db/repositories/runResultRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { ApiError } from "@/lib/http/errors";
import { findCutoffs, findMainReason, standingIn, type JobStanding, type MainReason } from "@/lib/results/standing";
import { failedRules } from "@/lib/results/reasons";
import type { Checklist, ChecklistItem, RuleType } from "@/lib/schemas/checklist";
import type { PlacementStatus } from "@/lib/schemas/placement";
import type { Resume } from "@/lib/schemas/resume";
import type { Group, Run } from "@/lib/schemas/run";
import type { RunResult } from "@/lib/schemas/runResult";
import { getSkills } from "@/lib/services/skillService";
import { statusOf } from "@/lib/services/placementService";
import { stateOf, type ResumeState } from "@/lib/services/studentListService";
import { findOpenings, type Opening } from "@/lib/services/whatIfService";
import { labelIn, type Skill } from "@/lib/skills";

/** One job the student was matched with: the result of its newest finished run that has the student. */
export interface StudentJob extends JobStanding {
  jobId: string;
  runId: string;
  company: string;
  title: string;
  group: Group;
  /** Of 100. Null without AI, as in the results. */
  score: number | null;
  /** What shut the student out, in words. */
  failed: string[];
  matchedAt: Date;
}

export interface HelpfulProof {
  /** A skill, or the requirement in the words of the JD. */
  label: string;
  /** The resume names it in at least one of these jobs, without work that uses it. */
  isListed: boolean;
  /** Jobs where this proof alone would have made the student a good match. */
  jobIds: string[];
}

export interface StudentDetail {
  student: {
    id: string;
    name: string;
    email: string;
    facts: { branch: string | null; cgpa: number | null; batch: number | null };
    isAvailable: boolean;
    resumeState: ResumeState;
    status: PlacementStatus;
  };
  /** Null unless placed. By hand: found outside Prism, and only that can be undone here. */
  placement: { company: string; role: string; lakhs: number | null; placedOn: Date | null; isByHand: boolean } | null;
  resumes: (Pick<Resume, "role" | "status" | "isPublished" | "createdAt"> & { id: string })[];
  summary: {
    /** `blocked`, `tooLow`, `close`, `needsLook` and `good` add up to it. */
    jobs: number;
    shortlisted: number;
    blocked: { total: number; byRule: { rule: RuleType; jobs: number }[] };
    tooLow: number;
    close: number;
    needsLook: number;
    good: number;
  };
  mainReason: MainReason;
  help: {
    /** Null when it could not be worked out right now. */
    proofs: HelpfulProof[] | null;
    /** The student can't change these. */
    cutoffs: { cgpa: number; jobs: number }[];
  };
  /** The newest first. */
  jobs: StudentJob[];
  /** For the officer to copy. It is about the resume, never about the person. Prism sends nothing. */
  note: string | null;
}

const USER_ID = /^[0-9a-f]{24}$/;

/** A result with everything it is read with. */
interface PastResult {
  result: RunResult;
  run: Run;
  checklist: Checklist;
}

/** Why this student is where they are, and what would have helped. */
export async function getStudentDetail(studentId: string, officerId: string): Promise<StudentDetail> {
  const [user] = USER_ID.test(studentId) ? await userRepository.findByIds([studentId]) : [];
  if (user?.role !== "STUDENT") throw new ApiError("NOT_FOUND", "This student does not exist.");

  const [past, resumes, entries, jobs, companies, skills, [byHand]] = await Promise.all([
    findPastResults(studentId),
    resumeRepository.listOwn(studentId),
    shortlistRepository.listOfStudent(studentId),
    jobRepository.list(),
    companyRepository.list(),
    getSkills(),
    placementRepository.list([studentId]),
  ]);
  const inUse = resumes.filter(({ isPublished, activeVersionId }) => isPublished && activeVersionId);
  const [items, openings, settings] = await Promise.all([
    resumeRepository.findItems(inUse.flatMap(({ activeVersionId }) => activeVersionId ?? [])),
    findOpenings(studentId, past.map(({ run }) => run._id), officerId),
    runRepository.findManySettings(past.map(({ run }) => run._id)),
  ]);

  const jobOf = new Map(jobs.map((job) => [job._id, job]));
  const companyOf = new Map(companies.map(({ _id, name }) => [_id, name]));
  const entryOf = new Map(entries.map((entry) => [entry.jobId, entry]));
  const rows = past.flatMap(({ result, run, checklist }): StudentJob[] => {
    const job = jobOf.get(run.jobId);
    const view = settings.get(run._id);
    if (!job || !view) return [];
    const entry = entryOf.get(job._id);
    const shortlist = entry ? { stage: entry.stage, stoppedBy: entry.stoppedBy } : null;
    return [{
      ...standingIn(result, checklist.items, view, shortlist),
      jobId: job._id,
      runId: run._id,
      company: companyOf.get(job.companyId) ?? "",
      title: job.title,
      group: result.group,
      score: run.usesAi && result.score !== null ? Math.round(result.score) : null,
      failed: failedRules(result.rules, checklist.rules),
      matchedAt: run.finishedAt ?? run.createdAt,
    }];
  });
  const findPlacement = (): StudentDetail["placement"] => {
    const accepted = entries.find(({ stage }) => stage === "ACCEPTED");
    const job = accepted && jobOf.get(accepted.jobId);
    if (job) {
      return { company: companyOf.get(job.companyId) ?? "", role: job.title, lakhs: accepted.lakhs, placedOn: accepted.stageDates.ACCEPTED ?? null, isByHand: false };
    }
    return byHand ? { company: byHand.company, role: byHand.role, lakhs: byHand.lakhs, placedOn: byHand.placedOn, isByHand: true } : null;
  };
  const proofs = openings && toProofs(openings, past, rows, skills);
  const { cgpa, branch, batch } = user.facts ?? {};
  return {
    student: {
      id: studentId,
      name: user.name,
      email: user.email,
      facts: { branch: branch?.value ?? null, cgpa: cgpa?.value ?? null, batch: batch?.value ?? null },
      isAvailable: user.availableForPlacement !== false,
      resumeState: stateOf(inUse, items, skills),
      status: statusOf(entries, byHand !== undefined),
    },
    placement: findPlacement(),
    resumes: resumes.map(({ _id: id, role, status, isPublished, createdAt }) => ({ id, role, status, isPublished, createdAt })),
    summary: summarise(rows, entries.length),
    // A shortlist counts also when the job has no result of the student any more.
    mainReason: byHand ? "PLACED" : findMainReason([...rows, ...entries.filter(({ jobId }) => !rows.some((row) => row.jobId === jobId)).map(onlyShortlisted)], inUse.length > 0),
    help: { proofs, cutoffs: findCutoffs(cutoffsOf(past)) },
    jobs: rows.sort((a, b) => b.matchedAt.getTime() - a.matchedAt.getTime()),
    note: proofs && writeStudentNote(proofs),
  };
}

const onlyShortlisted = ({ stage, stoppedBy }: NonNullable<JobStanding["shortlist"]>): JobStanding => ({
  outcome: "GOOD", blockedBy: [], missing: [], shortlist: { stage, stoppedBy },
});

async function findPastResults(studentId: string): Promise<PastResult[]> {
  const results = await runResultRepository.listOfStudent(studentId);
  const runs = await runRepository.findDone(results.map(({ runId }) => runId));
  const newest = [...Map.groupBy(runs, ({ jobId }) => jobId).values()].map((ofJob) =>
    ofJob.reduce((latest, run) => (run.createdAt > latest.createdAt ? run : latest)),
  );
  const checklists = await checklistRepository.findCurrent(newest.map(({ jobId, checklistVersion }) => ({ _id: jobId, checklistVersion })));
  const resultOf = new Map(results.map((result) => [result.runId, result]));
  const checklistOf = new Map(checklists.map((checklist) => [checklist.jobId, checklist]));
  return newest.flatMap((run) => {
    const result = resultOf.get(run._id);
    const checklist = checklistOf.get(run.jobId);
    return result && checklist ? [{ result, run, checklist }] : [];
  });
}

function summarise(rows: StudentJob[], shortlisted: number): StudentDetail["summary"] {
  const count = (outcome: JobStanding["outcome"]) => rows.filter((row) => row.outcome === outcome).length;
  const rules = Map.groupBy(rows.flatMap(({ blockedBy }) => blockedBy), (rule) => rule);
  return {
    jobs: rows.length,
    shortlisted,
    blocked: { total: count("BLOCKED"), byRule: [...rules].map(([rule, found]) => ({ rule, jobs: found.length })) },
    tooLow: count("TOO_LOW"),
    close: count("CLOSE"),
    needsLook: count("NEEDS_LOOK"),
    good: count("GOOD"),
  };
}

/** Jobs where the CGPA cutoff is the only rule that shut the student out. */
function cutoffsOf(past: PastResult[]): number[] {
  return past.flatMap(({ result, checklist }) => {
    const failed = result.rules.filter(({ blocking, result: answer }) => blocking && answer === "FAIL");
    const cutoff = checklist.rules.find((rule) => rule.type === "MIN_CGPA");
    return failed.length === 1 && failed[0].rule === "MIN_CGPA" && cutoff?.type === "MIN_CGPA" ? [cutoff.value] : [];
  });
}

function toProofs(openings: Opening[], past: PastResult[], rows: StudentJob[], skills: Skill[]): HelpfulProof[] {
  const pastOf = new Map(past.map((one) => [one.run._id, one]));
  const rowOf = new Map(rows.map((row) => [row.runId, row]));
  const label = labelIn(skills);
  const found = openings.flatMap(({ runId, itemId }) => {
    const item = pastOf.get(runId)?.checklist.items.find(({ id }) => id === itemId);
    const row = rowOf.get(runId);
    if (!item || !row) return [];
    const isListed = row.missing.some((missing) => missing.itemId === itemId && missing.answer === "LISTED");
    return [{ label: nameOf(item, label), isListed, jobId: row.jobId }];
  });
  // Two jobs rarely use the same words, but they often ask for the same skill.
  return [...Map.groupBy(found, (one) => one.label)]
    .map(([name, same]) => ({ label: name, isListed: same.some(({ isListed }) => isListed), jobIds: [...new Set(same.map(({ jobId }) => jobId))] }))
    .sort((a, b) => b.jobIds.length - a.jobIds.length || a.label.localeCompare(b.label));
}

const nameOf = ({ skills, text }: ChecklistItem, label: (name: string) => string) => (skills.length === 1 ? label(skills[0]) : text);

/** It asks for proof of real work, and never says to add something the student has not done. */
export function writeStudentNote([first]: HelpfulProof[]): string | null {
  if (!first) return null;
  return first.isListed
    ? `Your resume lists "${first.label}" but shows no work that uses it. If you have used it, add that project or internship and say what you did.`
    : `Several companies ask for "${first.label}", and your resume does not show it. If you have done this, add the project or internship and say what you did.`;
}
