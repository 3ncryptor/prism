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
  lastActivityAt: Date;
}

export class CompanyNotFoundError extends ApiError {
  constructor() {
    super("NOT_FOUND", "This company does not exist.");
    this.name = "CompanyNotFoundError";
  }
}

const toView = ({ _id: id, name, notes }: Company): CompanyView => ({ id, name, notes });

function toRow(company: Company, records: JobRecords[]): CompanyRow {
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
    lastActivityAt: new Date(Math.max(...times)),
  };
}

/** The last active company first. */
export async function listCompanies(): Promise<CompanyRow[]> {
  const [companies, records] = await Promise.all([companyRepository.list(), listJobs()]);
  return companies
    .map((company) => toRow(company, records.filter(({ job }) => job.companyId === company._id)))
    .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
}

export async function createCompany(name: string, officerId: string): Promise<CompanyView> {
  const company = await companyRepository.create(name);
  await recordAudit({ action: "COMPANY_CREATED", actorId: officerId, targetId: company._id });
  return toView(company);
}

export async function getCompany(
  id: string,
): Promise<{ company: CompanyView; jobs: JobView[]; habits: CompanyHabits | null }> {
  const company = await companyRepository.findById(id);
  if (!company) throw new CompanyNotFoundError();
  const [records, skills] = await Promise.all([listJobs(id), getSkills()]);
  return {
    company: toView(company),
    jobs: records.map(toJobView),
    habits: findHabits(records.map(({ checklist }) => checklist), labelIn(skills)),
  };
}

export async function saveCompanyNotes(id: string, notes: string, officerId: string): Promise<CompanyView> {
  if (!(await companyRepository.setNotes(id, notes))) throw new CompanyNotFoundError();
  await recordAudit({ action: "COMPANY_EDITED", actorId: officerId, targetId: id });
  const company = await companyRepository.findById(id);
  if (!company) throw new CompanyNotFoundError();
  return toView(company);
}
