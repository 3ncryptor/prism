import { announcementRepository } from "@/lib/db/repositories/announcementRepository";
import { companyRepository } from "@/lib/db/repositories/companyRepository";
import { jobRepository } from "@/lib/db/repositories/jobRepository";
import { userRepository } from "@/lib/db/repositories/userRepository";

/** One message. The same words for every student: the answer is on the page it opens. */
export interface NewsItem {
  jobId: string;
  company: string;
  title: string;
  publishedAt: Date;
  isNew: boolean;
}

/**
 * Published results, the newest first. There is one announcement for a result, not one for each
 * student, so nobody can be told twice or be left out.
 */
export async function listNews(studentId: string): Promise<NewsItem[]> {
  const [announcements, jobs, companies, user] = await Promise.all([
    announcementRepository.listShown(),
    jobRepository.list(),
    companyRepository.list(),
    userRepository.findById(studentId),
  ]);
  const seenAt = user?.newsSeenAt ?? user?.createdAt ?? new Date(0);
  return announcements.flatMap(({ jobId, publishedAt }) => {
    const job = jobs.find(({ _id }) => _id === jobId);
    const company = companies.find(({ _id }) => _id === job?.companyId);
    return job && company ? [{ jobId, company: company.name, title: job.title, publishedAt, isNew: publishedAt > seenAt }] : [];
  });
}

export const markNewsSeen = (studentId: string): Promise<void> => userRepository.markNewsSeen(studentId);
