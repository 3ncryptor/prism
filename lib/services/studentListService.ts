import { branchLabel } from "@/lib/config/branches";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { resumeRepository } from "@/lib/db/repositories/resumeRepository";
import { studentListRepository } from "@/lib/db/repositories/studentListRepository";
import { ApiError } from "@/lib/http/errors";
import { PLACEMENT_NAMES } from "@/lib/results/words";
import type { PlacementStatus } from "@/lib/schemas/placement";
import type { ProofItem, ResumeRole } from "@/lib/schemas/resume";
import type { ListedStudent, StudentFilter, StudentView } from "@/lib/schemas/studentList";
import { recordAudit } from "@/lib/services/auditService";
import { getSkills } from "@/lib/services/skillService";
import { summariseSkills } from "@/lib/services/skillSummary";
import type { Skill } from "@/lib/skills";

const PAGE = 50;
const MAX_EXPORT = 5_000;
const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** THIN: more skills are only listed than are used in any work, or none is used. NEW: uploaded in the last 7 days. */
export type ResumeState = "GOOD" | "THIN" | "NEW" | "MISSING";
const STATE_WORDS: Record<ResumeState, string> = { GOOD: "Good", THIN: "Proof thin", NEW: "New", MISSING: "Missing" };

export interface StudentRow {
  id: string;
  name: string;
  email: string;
  cgpa: number | null;
  branch: string | null;
  /** The student's own choices. */
  roles: ResumeRole[];
  /** What Prism suggests on top of them. */
  suggestedRoles: ResumeRole[];
  shortlisted: number;
  status: PlacementStatus;
  resume: ResumeState;
}

export interface StudentList {
  students: StudentRow[];
  /** Null at the end of the list. */
  cursor: string | null;
  counts: Record<StudentView, number>;
  /** False until a student was shortlisted anywhere. Then the number and its filter say nothing. */
  hasShortlists: boolean;
}

export async function listStudents(filter: StudentFilter, cursor?: string): Promise<StudentList> {
  const [page, hasShortlists] = await Promise.all([
    studentListRepository.list(filter, PAGE + 1, cursor),
    studentListRepository.hasShortlists(),
  ]);
  if (!page) throw new ApiError("CONFLICT", "The list has changed. Load the page again.");
  const shown = page.students.slice(0, PAGE);
  const cursorAfter = page.students.length > PAGE ? shown[shown.length - 1].id : null;
  return { students: await toRows(shown), cursor: cursorAfter, counts: page.counts, hasShortlists };
}

/** Everyone the filter finds, as rows of a CSV file. */
export async function exportStudents(filter: StudentFilter, officerId: string): Promise<(string | number | null)[][]> {
  const page = await studentListRepository.list(filter, MAX_EXPORT + 1);
  if (!page || page.students.length > MAX_EXPORT) {
    throw new ApiError("INVALID", `One file holds at most ${MAX_EXPORT} students. Use a filter.`);
  }
  const rows = await toRows(page.students);
  await recordAudit({ action: "STUDENTS_EXPORTED", actorId: officerId, targetId: null });
  const batchOf = new Map(page.students.map(({ id, batch }) => [id, batch ?? null]));
  const words = (roles: ResumeRole[]) => roles.map((role) => RESUME_ROLES[role]).join(", ");
  return [
    ["Name", "Email", "Branch", "CGPA", "Graduating", "Roles", "Suggested roles", "Shortlisted", "Placement", "Resume"],
    ...rows.map(({ id, name, email, branch, cgpa, roles, suggestedRoles, shortlisted, status, resume }) => [
      name, email, branch && branchLabel(branch), cgpa, batchOf.get(id) ?? null, words(roles), words(suggestedRoles), shortlisted, PLACEMENT_NAMES[status], STATE_WORDS[resume],
    ]),
  ];
}

async function toRows(students: ListedStudent[]): Promise<StudentRow[]> {
  const versions = students.flatMap(({ resumes }) => resumes.map(({ activeVersionId }) => activeVersionId));
  const [items, skills] = await Promise.all([resumeRepository.findItems(versions), getSkills()]);
  const itemsOf = Map.groupBy(items, ({ resumeVersionId }) => resumeVersionId);
  return students.map(({ id, name, email, cgpa, branch, resumes, shortlisted, status }) => {
    const roles = [...new Set(resumes.map(({ role }) => role))];
    const suggested = new Set(resumes.flatMap(({ suggestedRoles }) => suggestedRoles));
    const own = resumes.flatMap(({ activeVersionId }) => itemsOf.get(activeVersionId) ?? []);
    return {
      id, name, email, cgpa: cgpa ?? null, branch: branch ?? null, roles,
      suggestedRoles: [...suggested].filter((role) => !roles.includes(role)),
      shortlisted,
      status,
      resume: stateOf(resumes, own, skills),
    };
  });
}

export function stateOf(resumes: Pick<ListedStudent["resumes"][number], "createdAt">[], items: ProofItem[], skills: Skill[], now = Date.now()): ResumeState {
  if (resumes.length === 0) return "MISSING";
  const { shown, listed } = summariseSkills(items, skills);
  if (shown.length === 0 || listed.length > shown.length) return "THIN";
  return resumes.some(({ createdAt }) => now - createdAt.getTime() < NEW_FOR_MS) ? "NEW" : "GOOD";
}
