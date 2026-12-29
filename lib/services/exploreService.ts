import { branchLabel } from "@/lib/config/branches";
import { RESUME_ROLES, type ResumeRole } from "@/lib/config/resumeRoles";
import { insightsRepository } from "@/lib/db/repositories/insightsRepository";
import { savedViewRepository } from "@/lib/db/repositories/savedViewRepository";
import { CGPA_BAND_NAMES } from "@/lib/insights/bands";
import { explain, type Difference } from "@/lib/insights/explain";
import { entryFacts, leaveOut, studentFacts } from "@/lib/insights/facts";
import { listCounted, type Split } from "@/lib/insights/measures";
import { sentEntries } from "@/lib/insights/outcomes";
import { countedStudents, type SeasonRecords } from "@/lib/insights/records";
import { shareOf, SMALLEST_SHARE, type Share } from "@/lib/insights/share";
import { buildTable, keepOnly, openCell, type Cell, type Table, type TablePart } from "@/lib/insights/table";
import { ApiError } from "@/lib/http/errors";
import { GROUP_NAMES } from "@/lib/results/words";
import type { ExplainInput, ExploreInput, Question, SavedView, SavedViewInput, Season } from "@/lib/schemas/insights";
import type { Group } from "@/lib/schemas/run";
import type { PersonView } from "@/lib/services/insightsService";
import { chooseSeason, listSeasons, loadMarks, loadSeason } from "@/lib/services/seasonService";
import { getSkills } from "@/lib/services/skillService";
import { labelIn, type SkillName } from "@/lib/skills";

type Labelled = TablePart & { label: string };

export interface ExploreTable extends Omit<Table, "rows" | "columns"> {
  season: Season;
  rows: Labelled[];
  columns: Labelled[];
}

/** Who is behind one cell. `count` and `total` are those of the table. */
export interface ExploreCell extends Share {
  season: Season;
  /** Behind `count`. One student with several entries is here once. */
  studentIds: string[];
  /** Behind `total`. */
  ofStudentIds: string[];
  people: PersonView[];
}

export async function explore(input: ExploreInput): Promise<ExploreTable | ExploreCell> {
  const { records, skills, labels } = await loadFor(input, needsSkills(input));
  const all = keepOnly(listCounted(input.measure, input.show, withResume(records, input.hasResume), skills), input.only);
  if (input.cell) return openedCell(all, input, input.cell, records);
  const table = buildTable(all, input.rows, input.columns);
  const withLabels = (parts: TablePart[], split: Split) => parts.map((part) => ({ ...part, label: labelFor(split, part.key, records, labels) }));
  return { ...table, season: records.season, rows: withLabels(table.rows, input.rows), columns: input.columns ? withLabels(table.columns, input.columns) : [] };
}

function openedCell(all: ReturnType<typeof listCounted>, { rows, columns }: Question, cell: Cell, records: SeasonRecords): ExploreCell {
  const inside = openCell(all, rows, columns, cell);
  const matching = inside.filter(({ isMatch }) => isMatch);
  const idsOf = (counted: typeof all) => [...new Set(counted.map(({ studentId }) => studentId))];
  const ofStudentIds = idsOf(inside);
  const isInside = new Set(ofStudentIds);
  return {
    season: records.season,
    ...shareOf(matching.length, inside.length),
    studentIds: idsOf(matching),
    ofStudentIds,
    people: records.students.filter(({ id }) => isInside.has(id)).map(({ id, name, email, branch }) => ({ id, name, email, branch })),
  };
}

const needsSkills = ({ rows, columns, only }: Question): boolean => rows === "SKILL" || columns === "SKILL" || only.SKILL !== undefined;

async function loadFor(filter: ExploreInput | ExplainInput, withSkills: boolean) {
  const season = filter.season ?? chooseSeason(await listSeasons());
  const records = await loadSeason(season, filter);
  const [skills, labels] = withSkills
    ? await Promise.all([insightsRepository.listSkills(records.students.map(({ id }) => id)), getSkills()])
    : [[], []];
  return { records, skills, labels };
}

function withResume(records: SeasonRecords, hasResume: boolean | undefined): SeasonRecords {
  return hasResume === undefined ? records : { ...records, students: records.students.filter(({ roles }) => roles.length > 0 === hasResume) };
}

const PLAIN_NAMES: Record<string, string> = {
  UNKNOWN: "Unknown", NONE: "None", OTHERS: "Others", NOT_LISTED: "On no shortlist", NOT_SENT: "Not sent yet", SENT: "Sent", INTERVIEWED: "Interviewed",
  OFFER: "Offer", ACCEPTED: "Accepted", TEST: "Test", INTERVIEW_DEPTH: "Interview: depth", COMMUNICATION: "Communication", WITHDREW: "Withdrew",
  ROLE_FILLED: "Role filled", OTHER: "Other",
};

function labelFor(split: Split, key: string, { jobs }: SeasonRecords, skills: SkillName[]): string {
  if (Object.hasOwn(PLAIN_NAMES, key)) return PLAIN_NAMES[key];
  if (split === "BRANCH") return branchLabel(key);
  if (split === "CGPA") return CGPA_BAND_NAMES[key as keyof typeof CGPA_BAND_NAMES];
  if (split === "ROLE") return RESUME_ROLES[key as ResumeRole];
  if (split === "GROUP") return GROUP_NAMES[key as Group];
  if (split === "SKILL") return labelIn(skills)(key);
  if (split === "COMPANY") return jobs.find(({ companyId }) => companyId === key)?.company ?? key;
  const job = split === "JOB" ? jobs.find(({ id }) => id === key) : undefined;
  return job ? `${job.company}, ${job.title}` : key;
}

export interface Explanation {
  season: Season;
  /** How many are compared, and how many different students that is. */
  group: { count: number; students: number };
  others: { count: number; students: number };
  /** Chosen, but not under these filters. They are in neither side. */
  notFound: number;
  /** LIKELY first. A pattern, never a proof of a cause. */
  differences: (Omit<Difference, "inGroup" | "inOthers"> & { label: string | null; inGroup: Share; inOthers: Share })[];
}

/** What sets a group apart from everyone else under the same filters. */
export async function explainGroup(input: ExplainInput): Promise<Explanation> {
  const { records, skills } = await loadFor(input, input.unit === "STUDENTS");
  const all = input.unit === "STUDENTS" ? factsOfStudents(records, skills) : await factsOfSent(records);
  const wanted = new Set(input.ids);
  const group = all.filter(({ id }) => wanted.has(id));
  const others = all.filter(({ id }) => !wanted.has(id));
  if (group.length < SMALLEST_SHARE || others.length < SMALLEST_SHARE) {
    const message = `Both the group and the others need at least ${SMALLEST_SHARE}. With fewer, nothing can be told from luck.`;
    throw new ApiError("INVALID", message, { ids: message });
  }
  const read = (side: typeof all) => side.map(({ facts }) => leaveOut(facts, input.leaveOut));
  const size = (side: typeof all) => ({ count: side.length, students: new Set(side.map(({ studentId }) => studentId)).size });
  const toShare = ({ count, total }: Difference["inGroup"]) => shareOf(count, total);
  return {
    season: records.season,
    group: size(group),
    others: size(others),
    notFound: wanted.size - group.length,
    differences: (explain(read(group), read(others)) ?? []).map(({ inGroup, inOthers, ...difference }) => ({
      ...difference,
      label: labelOfFact(difference, records),
      inGroup: toShare(inGroup),
      inOthers: toShare(inOthers),
    })),
  };
}

const SPLIT_OF_FACT: Record<string, Split> = { BRANCH: "BRANCH", CGPA: "CGPA", JOB_ROLE: "ROLE", COMPANY: "COMPANY", GROUP: "GROUP" };
/** Null for "yes" and "no", which need none. */
const labelOfFact = ({ fact, value }: Pick<Difference, "fact" | "value">, records: SeasonRecords): string | null =>
  Object.hasOwn(SPLIT_OF_FACT, fact) ? labelFor(SPLIT_OF_FACT[fact], value, records, []) : null;

function factsOfStudents(records: SeasonRecords, skills: Parameters<typeof studentFacts>[1]) {
  const skillsOf = Map.groupBy(skills, ({ studentId }) => studentId);
  return countedStudents(records).map((student) => ({ id: student.id, studentId: student.id, facts: studentFacts(student, skillsOf.get(student.id) ?? []) }));
}

async function factsOfSent(records: SeasonRecords) {
  const sent = sentEntries(records);
  const marksOf = await loadMarks(records, sent);
  const studentOf = new Map(records.students.map((student) => [student.id, student]));
  const jobOf = new Map(records.jobs.map((job) => [job.id, job]));
  return sent.flatMap((entry) => {
    const student = studentOf.get(entry.studentId);
    const job = jobOf.get(entry.jobId);
    return student && job ? [{ id: entry.id, studentId: student.id, facts: entryFacts(entry, student, job, marksOf(entry)) }] : [];
  });
}

export type SavedViewView = Pick<SavedView, "name" | "question"> & { id: string };
const MAX_VIEWS = 50;
const toView = ({ _id: id, name, question }: SavedView): SavedViewView => ({ id, name, question });

export const listViews = async (officerId: string): Promise<SavedViewView[]> => (await savedViewRepository.list(officerId)).map(toView);

export async function saveView(officerId: string, input: SavedViewInput): Promise<SavedViewView> {
  const existing = await savedViewRepository.list(officerId);
  if (existing.length >= MAX_VIEWS) throw new ApiError("CONFLICT", `You have ${MAX_VIEWS} saved views. Remove one first.`);
  return toView(await savedViewRepository.create(officerId, input));
}

export async function removeView(officerId: string, id: string): Promise<void> {
  if (!(await savedViewRepository.remove(officerId, id))) throw new ApiError("NOT_FOUND", "This view does not exist.");
}
