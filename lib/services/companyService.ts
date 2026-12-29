import { runRepository } from "@/lib/db/repositories/runRepository";
import { shortlistRepository } from "@/lib/db/repositories/shortlistRepository";
import { countStops, jobFigures, type JobFigures, type StopCount } from "@/lib/services/companyFigures";
import { averageDays, type CountedEntry } from "@/lib/today/kpis";
import { companyRepository } from "@/lib/db/repositories/companyRepository";
import { ApiError } from "@/lib/http/errors";
import type { Company } from "@/lib/schemas/company";
import { recordAudit } from "@/lib/services/auditService";
import { findHabits, type CompanyHabits } from "@/lib/services/companyHabits";
import { isWorking } from "@/lib/services/draftStage";
import { listJobs, toJobView, type JobRecords, type JobView } from "@/lib/services/jobService";
import { getSkills } from "@/lib/services/skillService";
import { labelIn } from "@/lib/skills";

export type CompanyView = Pick<Company, "name" | "notes"> & { id: string };

/** One row of the company list. */
export interface CompanyRow {
  id: string;
  name: string;
  jobs: number;
  openJobs: number;
  /** Open jobs by what happens next with their checklist. */
  drafting: number;
  toApprove: number;
  failed: number;
  sent: number;
  offers: number;
  /** On average, from the upload of a JD to the first student sent. Null until a list was sent. */
  daysToShortlist: number | null;
  lastActivityAt: Date;
}

export class CompanyNotFoundError extends ApiError {
  constructor() {
    super("NOT_FOUND", "This company does not exist.");
    this.name = "CompanyNotFoundError";
  }
}

const toView = ({ _id: id, name, notes }: Company): CompanyView => ({ id, name, notes });

function toRow(company: Company, records: JobRecords[], entries: CountedEntry[], now: Date): CompanyRow {
  const { sent, offers } = jobFigures(undefined, entries);
  const jobs = records.map(toJobView);
  const open = jobs.filter(({ isOpen }) => isOpen);
  const times = [company, ...jobs].map(({ updatedAt }) => updatedAt.getTime());
  return {
    id: company._id,
    name: company.name,
    jobs: jobs.length,
    openJobs: open.length,
    drafting: open.filter(({ stage }) => isWorking(stage)).length,
    toApprove: open.filter(({ stage }) => stage === "DRAFT").length,
    failed: open.filter(({ stage }) => stage === "FAILED").length,
    sent,
    offers,
    daysToShortlist: averageDays({ jobs, entries }, now),
    lastActivityAt: new Date(Math.max(...times)),
  };
}

/** The last active company first. */
export async function listCompanies(now = new Date()): Promise<CompanyRow[]> {
  const [companies, records, entries] = await Promise.all([companyRepository.list(), listJobs(), shortlistRepository.listCounted()]);
  const jobsOf = Map.groupBy(records, ({ job }) => job.companyId);
  const entriesOf = Map.groupBy(entries, ({ jobId }) => jobId);
  return companies
    .map((company) => {
      const own = jobsOf.get(company._id) ?? [];
      return toRow(company, own, own.flatMap(({ job }) => entriesOf.get(job._id) ?? []), now);
    })
    .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
}

export async function createCompany(name: string, officerId: string): Promise<CompanyView> {
  const company = await companyRepository.create(name);
  await recordAudit({ action: "COMPANY_CREATED", actorId: officerId, targetId: company._id });
  return toView(company);
}

export interface CompanyDetail {
  company: CompanyView;
  jobs: (JobView & JobFigures)[];
  habits: CompanyHabits | null;
  /** Why this company did not take students who were sent. */
  stops: StopCount[];
}

export async function getCompany(id: string): Promise<CompanyDetail> {
  const company = await companyRepository.findById(id);
  if (!company) throw new CompanyNotFoundError();
  const [records, skills] = await Promise.all([listJobs(id), getSkills()]);
  const jobIds = records.map(({ job }) => job._id);
  const [runs, entries] = await Promise.all([runRepository.findNewest(jobIds, ["DONE"]), shortlistRepository.listCounted(jobIds)]);
  const runOf = new Map(runs.map((run) => [run.jobId, run]));
  const entriesOf = Map.groupBy(entries, ({ jobId }) => jobId);
  return {
    company: toView(company),
    jobs: records.map((record) => ({ ...toJobView(record), ...jobFigures(runOf.get(record.job._id), entriesOf.get(record.job._id) ?? []) })),
    habits: findHabits(records.map(({ checklist }) => checklist), labelIn(skills)),
    stops: countStops(entries),
  };
}

export async function saveCompanyNotes(id: string, notes: string, officerId: string): Promise<CompanyView> {
  if (!(await companyRepository.setNotes(id, notes))) throw new CompanyNotFoundError();
  await recordAudit({ action: "COMPANY_EDITED", actorId: officerId, targetId: id });
  const company = await companyRepository.findById(id);
  if (!company) throw new CompanyNotFoundError();
  return toView(company);
}
