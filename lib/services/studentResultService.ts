import { checklistRepository } from "@/lib/db/repositories/checklistRepository";
import { companyRepository } from "@/lib/db/repositories/companyRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { studentResultRepository } from "@/lib/db/repositories/studentResultRepository";
import { describeResult, type StudentResult } from "@/lib/services/studentResult";

export interface StudentJobResult extends StudentResult {
  jobId: string;
  title: string;
  company: string;
}

/** The student's own published results, the newest first. */
export async function listOwnResults(studentId: string): Promise<StudentJobResult[]> {
  const results = await studentResultRepository.listPublished(studentId);
  if (results.length === 0) return [];

  const entryIds = results.flatMap(({ marks }) => marks.flatMap(({ proofItemId }) => proofItemId ?? []));
  const [jobs, companies, checklists, titles] = await Promise.all([
    jobRepository.list(),
    companyRepository.list(),
    checklistRepository.findCurrent(results.map(({ jobId, checklistVersion }) => ({ _id: jobId, checklistVersion }))),
    studentResultRepository.findTitles(entryIds, studentId),
  ]);

  return results.flatMap((result) => {
    const job = jobs.find(({ _id }) => _id === result.jobId);
    const company = companies.find(({ _id }) => _id === job?.companyId);
    const checklist = checklists.find(({ jobId }) => jobId === result.jobId);
    if (!job || !company || !checklist) return [];
    return [{ jobId: job._id, title: job.title, company: company.name, ...describeResult(result, checklist, titles) }];
  });
}
