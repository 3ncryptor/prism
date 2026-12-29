import { checklistRepository } from "@/lib/db/repositories/checklistRepository";
import { resumeRepository } from "@/lib/db/repositories/resumeRepository";
import { runRepository } from "@/lib/db/repositories/runRepository";
import { runResultRepository } from "@/lib/db/repositories/runResultRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { pageOf, readPages } from "@/lib/files/findPages";
import { readFile } from "@/lib/files/store";
import { ApiError } from "@/lib/http/errors";
import type { Checklist } from "@/lib/schemas/checklist";
import type { Resume } from "@/lib/schemas/resume";
import { GROUPS, type Group, type Run } from "@/lib/schemas/run";
import type { ItemMark, ProofEntry, ResultsQuery, RunResult, ViewSettings } from "@/lib/schemas/runResult";
import {
  answerOf, bestMark, confidenceOf, countCore, isWaitingForAi, levelOf, questionFor, quoteFrom, unclearItems,
  type Level, type MarkAnswer,
} from "@/lib/results/marks";
import { failedRules, reasonsToLook } from "@/lib/results/reasons";
import type { Confidence, CoreCount } from "@/lib/results/words";
import { findSettled, findUnsettled, type SettlementView } from "@/lib/services/settlementService";
import { getLatestRun, getRun, type RunView } from "@/lib/services/runService";

export const RESULTS_PER_PAGE = 50;

/** One requirement and what the resume shows of it, without the proof. */
export interface MarkSummary {
  text: string;
  level: Level;
  answer: MarkAnswer["answer"];
}

/** One student in a list of results. */
export interface ResultRow {
  studentId: string;
  name: string;
  branch: string | null;
  cgpa: number | null;
  group: Group;
  /** Null until the run is done, and for students who are not eligible. */
  position: number | null;
  /** The role of the resume the marks come from. */
  role: string | null;
  core: CoreCount | null;
  /** Every requirement in the order of the checklist, for the small squares. */
  marks: MarkSummary[];
  confidence: Confidence | null;
  proof: string | null;
  /** What shut the student out. */
  failed: string[];
  /** AI has not read the resume yet, so the place in the list may change. */
  isWaiting: boolean;
  /** For Needs a look: what an officer decided. The group stays as the run made it. */
  settled: SettlementView | null;
}

export interface ResultPage {
  rows: ResultRow[];
  /** How many match the search in this group. */
  total: number;
  nextCursor: string | null;
}

export interface ProofView {
  quote: string;
  entry: string;
  type: ProofEntry["type"];
  /** Null when the line was not found in the PDF. */
  page: number | null;
}

export interface MarkView extends MarkAnswer {
  itemId: string;
  text: string;
  level: Level;
  basis: ItemMark["basis"];
  proof: ProofView | null;
}

export interface ResultDetail {
  studentId: string;
  name: string;
  facts: { branch: string | null; cgpa: number | null; batch: number | null };
  group: Group;
  otherwise: Group | null;
  position: number | null;
  /** Of 100. Null without AI, because code misses too much for a number to mean anything. */
  score: number | null;
  confidence: Confidence | null;
  /** Must-haves that the resume leaves open, and what to ask about the first one. */
  unclear: string[];
  question: string | null;
  resume: { id: string; role: string | null; isInUse: boolean } | null;
  otherRoles: string[];
  marks: MarkView[];
  failed: string[];
  reasons: string[];
  isWaiting: boolean;
  settled: SettlementView | null;
}

export interface JobResults {
  latest: RunView | null;
  /** The run whose results are shown. It is an earlier one while a new run waits, or after it failed. */
  shown: RunView | null;
  counts: Partial<Record<Group, number>>;
  group: Group;
  page: ResultPage;
  shortlisted: string[];
  /** Students still see the results of an earlier run. */
  isEarlierPublished: boolean;
}

const NO_ROWS: ResultPage = { rows: [], total: 0, nextCursor: null };

/** What every result of one run is read with. */
export interface RunContext {
  run: Run;
  checklist: Checklist;
  settings: ViewSettings;
}

/** Null while the run has not begun, when nobody has a result. */
export async function findContext(run: Run): Promise<RunContext | null> {
  const [checklist, settings] = await Promise.all([
    checklistRepository.find(run.jobId, run.checklistVersion),
    runRepository.findSettings(run._id),
  ]);
  return checklist && settings && { run, checklist, settings };
}

async function getContext(runId: string): Promise<RunContext | null> {
  const run = await runRepository.findById(runId);
  if (!run) throw new ApiError("NOT_FOUND", "This run does not exist.");
  return findContext(run);
}

/** Everything the results page of a job starts with. Without a group it is the best one that has students. */
export async function getJobResults(jobId: string, wanted?: Group): Promise<JobResults> {
  const [latest, shownRun, entries, publishedId] = await Promise.all([
    getLatestRun(jobId),
    runRepository.findShown(jobId),
    shortlistRepository.list(jobId),
    runRepository.findPublishedId(jobId),
  ]);
  const shown = shownRun && (shownRun._id === latest?.id ? latest : await getRun(shownRun._id));
  const counts = shown ? await runResultRepository.countGroups(shown.id) : {};
  const group = wanted ?? GROUPS.find((name) => counts[name]) ?? "STRONG";
  const page = shown ? await getResults(shown.id, { group, cursor: 0, search: "", settled: "ALL" }) : NO_ROWS;
  return {
    latest,
    shown,
    counts,
    group,
    page,
    shortlisted: entries.map(({ studentId }) => studentId),
    isEarlierPublished: publishedId !== null && publishedId !== shown?.id,
  };
}

/** One page of a group, best first. The search looks at names. */
export async function getResults(runId: string, { group, cursor, search, settled }: ResultsQuery): Promise<ResultPage> {
  const context = await getContext(runId);
  if (!context) return NO_ROWS;
  const everyone = await runResultRepository.listGroup(runId, group);
  const inGroup = settled === "NO" ? await withoutSettled(everyone, context.run) : everyone;
  const found = search ? await withName(inGroup, search) : inGroup;
  const end = cursor + RESULTS_PER_PAGE;
  const results = await runResultRepository.findMany(runId, found.slice(cursor, end));
  return { rows: await toRows(results, context), total: found.length, nextCursor: end < found.length ? String(end) : null };
}

async function withoutSettled(studentIds: string[], run: Run): Promise<string[]> {
  const open = new Set((await findUnsettled([run])).get(run._id)?.map(({ studentId }) => studentId));
  return studentIds.filter((id) => open.has(id));
}

async function withName(studentIds: string[], search: string): Promise<string[]> {
  const wanted = search.toLocaleLowerCase("en");
  const users = await userRepository.findByIds(studentIds);
  const matching = new Set(users.filter(({ name }) => name.toLocaleLowerCase("en").includes(wanted)).map(({ _id }) => _id));
  return studentIds.filter((id) => matching.has(id));
}

export async function toRows(results: RunResult[], { run, checklist, settings }: RunContext): Promise<ResultRow[]> {
  const { items, rules } = checklist;
  const best = new Map(results.map((result) => [result.studentId, bestMark(items, result.marks)]));
  const [users, entries, settled] = await Promise.all([
    userRepository.findByIds(results.map(({ studentId }) => studentId)),
    runResultRepository.findProof([...best.values()].flatMap((mark) => mark?.proofItemId ?? [])),
    findSettled(run, results),
  ]);
  const userOf = new Map(users.map((user) => [user._id, user]));

  // Someone who deletes the account while this runs is left out, as they would be a moment later.
  return results.flatMap((result) => {
    const { studentId, group, position, marks } = result;
    const user = userOf.get(studentId);
    if (!user) return [];
    const mark = best.get(studentId);
    const entry = mark?.proofItemId && entries.get(mark.proofItemId);
    const item = mark && items.find(({ id }) => id === mark.itemId);
    const isMarked = marks.length > 0;
    return [{
      studentId,
      name: user.name,
      branch: user.facts?.branch?.value ?? null,
      cgpa: user.facts?.cgpa?.value ?? null,
      group,
      position,
      role: roleOf(result),
      core: isMarked ? countCore(items, marks, settings.groups.strongCoreUsed) : null,
      marks: items.flatMap((item) => {
        const found = marks.find(({ itemId }) => itemId === item.id);
        return found ? [{ text: item.text, level: levelOf(item), answer: answerOf(found, settings.read.unclearBelow).answer }] : [];
      }),
      confidence: confidenceOf(result.confidence, settings.confidence),
      proof: entry && item ? quoteFrom(item, entry) : null,
      failed: failedRules(result.rules, rules),
      isWaiting: run.status !== "DONE" && isWaitingForAi(result),
      settled: settled.get(studentId) ?? null,
    }];
  });
}

/** One student in one run: every requirement with its answer, its quote and the page of the quote. */
export async function getResult(runId: string, studentId: string): Promise<ResultDetail> {
  const context = await getContext(runId);
  const result = context && (await runResultRepository.find(runId, studentId));
  const [user] = result ? await userRepository.findByIds([studentId]) : [];
  if (!context || !result || !user) throw new ApiError("NOT_FOUND", "This student has no result in this run.");

  const { run, checklist, settings } = context;
  const { items, rules } = checklist;
  const [entries, resume, settled] = await Promise.all([
    runResultRepository.findProof(result.marks.flatMap(({ proofItemId }) => proofItemId ?? [])),
    result.resumeId ? resumeRepository.findInUse(result.resumeId) : null,
    findSettled(run, [result]),
  ]);
  const pages = resume && entries.size > 0 ? await pagesOf(resume) : [];
  const markOf = new Map(result.marks.map((mark) => [mark.itemId, mark]));
  const unclear = result.marks.length > 0 ? unclearItems(items, result.marks) : [];
  const { cgpa, branch, batch } = user.facts ?? {};

  return {
    studentId,
    name: user.name,
    facts: { branch: branch?.value ?? null, cgpa: cgpa?.value ?? null, batch: batch?.value ?? null },
    group: result.group,
    otherwise: result.otherwise,
    position: result.position,
    score: run.usesAi && result.score !== null ? Math.round(result.score) : null,
    confidence: confidenceOf(result.confidence, settings.confidence),
    unclear: unclear.map(({ text }) => text),
    question: unclear.length > 0 ? questionFor(unclear[0]) : null,
    resume: result.resumeId ? { id: result.resumeId, role: roleOf(result), isInUse: resume !== null } : null,
    otherRoles: result.resumes.flatMap(({ resume: { resumeId, role } }) => (resumeId !== result.resumeId && role ? [RESUME_ROLES[role]] : [])),
    marks: items.flatMap((item) => {
      const mark = markOf.get(item.id);
      if (!mark) return [];
      const entry = mark.proofItemId ? entries.get(mark.proofItemId) : undefined;
      const quote = entry && quoteFrom(item, entry);
      const proof = entry && quote ? { quote, entry: entry.title, type: entry.type, page: pageOf(quote.replace(/…$/, ""), pages) } : null;
      return [{ itemId: item.id, text: item.text, level: levelOf(item), basis: mark.basis, ...answerOf(mark, settings.read.unclearBelow), proof }];
    }),
    failed: failedRules(result.rules, rules),
    reasons: reasonsToLook(result, rules, run.status === "DONE"),
    isWaiting: run.status !== "DONE" && isWaitingForAi(result),
    settled: settled.get(studentId) ?? null,
  };
}

function roleOf({ resumes, resumeId }: RunResult): string | null {
  const role = resumes.find(({ resume }) => resume.resumeId === resumeId)?.resume.role;
  return role ? RESUME_ROLES[role] : null;
}

async function pagesOf({ fileId, studentId }: Resume): Promise<string[]> {
  const stored = await readFile(fileId, { ownerId: studentId });
  return stored ? readPages(stored.data) : [];
}
