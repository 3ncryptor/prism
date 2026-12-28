import * as companies from "@/app/api/admin/companies/route";
import * as company from "@/app/api/admin/companies/[id]/route";
import * as companyJobs from "@/app/api/admin/companies/[id]/jobs/route";
import * as job from "@/app/api/admin/jobs/[id]/route";
import * as retry from "@/app/api/admin/jobs/[id]/retry/route";
import * as checklist from "@/app/api/admin/jobs/[id]/checklist/route";
import * as approve from "@/app/api/admin/jobs/[id]/checklist/approve/route";
import * as preview from "@/app/api/admin/jobs/[id]/checklist/preview/route";
import * as runs from "@/app/api/admin/jobs/[id]/runs/route";
import * as run from "@/app/api/admin/runs/[id]/route";
import type { ChecklistPreview } from "@/lib/services/checklistService";
import type { CompanyRow, CompanyView, getCompany } from "@/lib/services/companyService";
import type { ChecklistView, getJob, JobView } from "@/lib/services/jobService";
import type { RunView } from "@/lib/services/runService";
import type { Answer } from "../resumes/api";
import { json, request } from "../resumes/session";

async function read<T>(response: Response): Promise<Answer<T>> {
  return { status: response.status, body: await response.json() };
}

const at = (id: string) => ({ params: Promise.resolve({ id }) });
const none = { params: Promise.resolve({}) };

function jdForm(data: Uint8Array | null, fields: Record<string, string>): RequestInit {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  if (data) body.set("file", new File([Buffer.from(data)], "jd.pdf", { type: "application/pdf" }));
  return { method: "POST", body };
}

/** Calls the real officer route handlers, as whoever `signedIn` says. */
export const officerApi = {
  companies: async () => read<{ companies: CompanyRow[] }>(await companies.GET(request("/api/admin/companies"), none)),
  addCompany: async (name: unknown) =>
    read<{ company: CompanyView }>(await companies.POST(request("/api/admin/companies", json("POST", { name })), none)),
  company: async (id: string) =>
    read<Awaited<ReturnType<typeof getCompany>>>(await company.GET(request(`/api/admin/companies/${id}`), at(id))),
  saveNotes: async (id: string, notes: unknown) =>
    read<{ company: CompanyView }>(await company.PATCH(request(`/api/admin/companies/${id}`, json("PATCH", { notes })), at(id))),
  uploadJd: async (id: string, data: Uint8Array | null, fields: Record<string, string> = { title: "AI Engineer Intern", role: "AI" }) =>
    read<{ job: JobView }>(await companyJobs.POST(request(`/api/admin/companies/${id}/jobs`, jdForm(data, fields)), at(id))),
  job: async (id: string) => read<Awaited<ReturnType<typeof getJob>>>(await job.GET(request(`/api/admin/jobs/${id}`), at(id))),
  retry: async (id: string) => read<{ job: JobView }>(await retry.POST(request(`/api/admin/jobs/${id}/retry`, { method: "POST" }), at(id))),
  save: async (id: string, input: unknown) =>
    read<{ checklist: ChecklistView }>(await checklist.PUT(request(`/api/admin/jobs/${id}/checklist`, json("PUT", input)), at(id))),
  approve: async (id: string, seen: unknown) =>
    read<{ checklist: ChecklistView }>(
      await approve.POST(request(`/api/admin/jobs/${id}/checklist/approve`, json("POST", seen)), at(id)),
    ),
  startRun: async (id: string) => read<{ run: RunView }>(await runs.POST(request(`/api/admin/jobs/${id}/runs`, { method: "POST" }), at(id))),
  run: async (id: string) => read<{ run: RunView }>(await run.GET(request(`/api/admin/runs/${id}`), at(id))),
  preview: async (id: string, rules: unknown) =>
    read<{ preview: ChecklistPreview }>(
      await preview.POST(request(`/api/admin/jobs/${id}/checklist/preview`, json("POST", { rules })), at(id)),
    ),
};
