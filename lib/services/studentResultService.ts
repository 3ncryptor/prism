import { announcementRepository } from "@/lib/db/repositories/announcementRepository";
import { checklistRepository } from "@/lib/db/repositories/checklistRepository";
import { companyRepository } from "@/lib/db/repositories/companyRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { studentResultRepository } from "@/lib/db/repositories/studentResultRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";
import { ApiError } from "@/lib/http/errors";
import type { Announcement } from "@/lib/schemas/announcement";
import { hasReached, STAGES, type ShortlistEntry, type Stage } from "@/lib/schemas/shortlist";
import { describeResult, type StudentResult } from "@/lib/services/studentResult";

/** Only these two fields of another student ever leave the server (buildPlan.md D116). */
export interface NamedStudent {
  name: string;
  branch: string | null;
}

/** How far the student got with one company. */
export interface Progress {
  steps: { stage: Stage; on: Date | null }[];
  /** The company went on without the student, or the student withdrew. */
  isOver: boolean;
}

export interface StudentJobResult {
  jobId: string;
  title: string;
  company: string;
  publishedAt: Date | null;
  /** Null when Prism did not match the student for this job, for example without a resume. */
  own: StudentResult | null;
  /** Null when no shortlist was published with the results. */
  shortlist: { isOn: boolean; total: number } | null;
  /** Only for someone on the shortlist, once the company has it. */
  progress: Progress | null;
}

/** Every published result, the newest first: the student's own part, and whether they are on the list. */
export async function listOwnResults(studentId: string): Promise<StudentJobResult[]> {
  const [results, announcements, entries] = await Promise.all([
    studentResultRepository.listPublished(studentId),
    announcementRepository.listShown(),
    shortlistRepository.listOfStudent(studentId),
  ]);
  const jobIds = [...new Set([...announcements, ...results].map(({ jobId }) => jobId))];
  if (jobIds.length === 0) return [];

  const entryIds = results.flatMap(({ marks }) => marks.flatMap(({ proofItemId }) => proofItemId ?? []));
  const [jobs, companies, checklists, titles] = await Promise.all([
    jobRepository.list(),
    companyRepository.list(),
    checklistRepository.findCurrent(results.map(({ jobId, checklistVersion }) => ({ _id: jobId, checklistVersion }))),
    studentResultRepository.findTitles(entryIds, studentId),
  ]);

  return jobIds.flatMap((jobId) => {
    const job = jobs.find(({ _id }) => _id === jobId);
    const company = companies.find(({ _id }) => _id === job?.companyId);
    if (!job || !company) return [];
    const result = results.find((own) => own.jobId === jobId);
    const checklist = checklists.find((version) => version.jobId === jobId);
    const told = announcements.find((announcement) => announcement.jobId === jobId);
    const shortlist = told && describeList(told, studentId);
    return [
      {
        jobId,
        title: job.title,
        company: company.name,
        publishedAt: told?.publishedAt ?? null,
        own: result && checklist ? describeResult(result, checklist, titles) : null,
        shortlist: shortlist ?? null,
        progress: shortlist?.isOn ? describeProgress(entries.find((entry) => entry.jobId === jobId)) : null,
      },
    ];
  });
}

const describeList = ({ studentIds }: Announcement, studentId: string) =>
  studentIds.length === 0 ? null : { isOn: studentIds.includes(studentId), total: studentIds.length };

function describeProgress(entry: ShortlistEntry | undefined): Progress | null {
  if (!entry || !hasReached(entry, "SENT")) return null;
  const steps = STAGES.map((stage) => ({ stage, on: hasReached(entry, stage) ? (entry.stageDates[stage] ?? entry.updatedAt) : null }));
  return { steps, isOver: entry.stoppedBy !== null };
}

export interface OneResult extends StudentJobResult {
  /** Everyone on the list, by name. Null when the names are switched off, or there is no list. */
  names: NamedStudent[] | null;
}

export async function getOwnResult(jobId: string, studentId: string): Promise<OneResult> {
  const [results, announcements] = await Promise.all([listOwnResults(studentId), announcementRepository.listShown()]);
  const result = results.find((one) => one.jobId === jobId);
  if (!result) throw new ApiError("NOT_FOUND", "These results are not published.");
  const told = announcements.find((announcement) => announcement.jobId === jobId);
  return { ...result, names: told?.showNames && told.studentIds.length > 0 ? await findNames(told.studentIds) : null };
}

async function findNames(studentIds: string[]): Promise<NamedStudent[]> {
  const users = await userRepository.findByIds(studentIds);
  return users.map(({ name, facts }) => ({ name, branch: facts?.branch?.value ?? null })).sort((a, b) => a.name.localeCompare(b.name));
}
