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
import * as publish from "@/app/api/admin/runs/[id]/publish/route";
import * as tune from "@/app/api/admin/runs/[id]/tune/route";
import * as tunePreview from "@/app/api/admin/runs/[id]/tune/preview/route";
import * as newResults from "@/app/api/admin/runs/[id]/new-results/route";
import * as results from "@/app/api/admin/runs/[id]/results/route";
import * as result from "@/app/api/admin/runs/[id]/results/[studentId]/route";
import * as settlement from "@/app/api/admin/runs/[id]/results/[studentId]/settlement/route";
import * as resumeFile from "@/app/api/admin/resumes/[id]/file/route";
import * as shortlist from "@/app/api/admin/jobs/[id]/shortlist/[studentId]/route";
import * as exported from "@/app/api/admin/jobs/[id]/export/route";
import * as outcomes from "@/app/api/admin/jobs/[id]/outcomes/route";
import type { JobOutcomes, OutcomeAnswer } from "@/lib/services/outcomeService";
import * as assistant from "@/app/api/admin/jobs/[id]/assistant/route";
import * as quality from "@/app/api/admin/quality/route";
import * as today from "@/app/api/admin/today/route";
import * as student from "@/app/api/admin/students/[id]/route";
import * as placement from "@/app/api/admin/students/[id]/placement/route";
import * as goals from "@/app/api/admin/goals/route";
import * as why from "@/app/api/admin/jobs/[id]/why/route";
import type { Goals } from "@/lib/schemas/goals";
import type { ChecklistPreview } from "@/lib/services/checklistService";
import type { CompanyRow, CompanyView, getCompany } from "@/lib/services/companyService";
import type { ChecklistView, getJob, JobView } from "@/lib/services/jobService";
import type { NewResultRow } from "@/lib/services/newResultService";
import type { ResultDetail, ResultPage } from "@/lib/services/resultService";
import type { RunView } from "@/lib/services/runService";
import type { StudentDetail } from "@/lib/services/studentDetailService";
import type { AssistantEvent, ThreadView } from "@/lib/services/assistantService";
import type { QualityView } from "@/lib/services/qualityService";
import type { TodayView } from "@/lib/services/todayService";
import type { TunePreview } from "@/lib/services/tuneService";
import type { WhyView } from "@/lib/services/whyService";
import type { SettlementView } from "@/lib/services/settlementService";
import type { ShortlistEntryView } from "@/lib/services/shortlistService";
import type { Answer } from "../resumes/api";
import { json, request } from "../resumes/session";

async function read<T>(response: Response): Promise<Answer<T>> {
  return { status: response.status, body: await response.json() };
}

interface Download {
  bytes: Buffer;
  headers: Headers;
}

/** A file or a redirect when it goes well, and the usual JSON when it doesn't. */
async function readDownload(response: Response): Promise<Answer<Download>> {
  if (response.headers.get("content-type")?.startsWith("application/json")) return read(response);
  const data = { bytes: Buffer.from(await response.arrayBuffer()), headers: response.headers };
  return { status: response.status, body: { ok: true, data } };
}

const of = (id: string, studentId: string) => ({ params: Promise.resolve({ id, studentId }) });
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
  results: async (id: string, query: Record<string, string>) =>
    read<ResultPage>(await results.GET(request(`/api/admin/runs/${id}/results?${new URLSearchParams(query)}`), at(id))),
  result: async (id: string, studentId: string) =>
    read<{ result: ResultDetail }>(await result.GET(request(`/api/admin/runs/${id}/results/${studentId}`), of(id, studentId))),
  settle: async (id: string, studentId: string, input: unknown) =>
    read<{ settled: SettlementView }>(
      await settlement.PUT(request(`/api/admin/runs/${id}/results/${studentId}/settlement`, json("PUT", input)), of(id, studentId)),
    ),
  unsettle: async (id: string, studentId: string) =>
    read<{ studentId: string }>(
      await settlement.DELETE(request(`/api/admin/runs/${id}/results/${studentId}/settlement`, { method: "DELETE" }), of(id, studentId)),
    ),
  thread: async (id: string) => read<ThreadView>(await assistant.GET(request(`/api/admin/jobs/${id}/assistant`), at(id))),
  /** All lines of the answer, or the usual JSON when it was refused. */
  ask: async (id: string, input: unknown): Promise<Answer<AssistantEvent[]>> => {
    const response = await assistant.POST(request(`/api/admin/jobs/${id}/assistant`, json("POST", input)), at(id));
    if (!response.headers.get("content-type")?.startsWith("application/jsonl")) return read(response);
    const lines = (await response.text()).split("\n").filter(Boolean);
    return { status: response.status, body: { ok: true, data: lines.map((line) => JSON.parse(line)) } };
  },
  quality: async () => read<QualityView>(await quality.GET(request("/api/admin/quality"), none)),
  today: async () => read<TodayView>(await today.GET(request("/api/admin/today"), none)),
  why: async (id: string) => read<{ why: WhyView }>(await why.GET(request(`/api/admin/jobs/${id}/why`), at(id))),
  setGoals: async (input: unknown) => read<{ goals: Goals }>(await goals.PUT(request("/api/admin/goals", json("PUT", input)), none)),
  place: async (id: string, input: unknown) =>
    read<{ placement: { company: string } }>(await placement.PUT(request(`/api/admin/students/${id}/placement`, json("PUT", input)), at(id))),
  unplace: async (id: string) =>
    read<{ studentId: string }>(await placement.DELETE(request(`/api/admin/students/${id}/placement`, { method: "DELETE" }), at(id))),
  student: async (id: string) => read<StudentDetail>(await student.GET(request(`/api/admin/students/${id}`), at(id))),
  newResults: async (id: string) => read<{ results: NewResultRow[] }>(await newResults.GET(request(`/api/admin/runs/${id}/new-results`), at(id))),
  accept: async (id: string, wanted: unknown) =>
    read<{ accepted: number; left: number }>(
      await newResults.POST(request(`/api/admin/runs/${id}/new-results`, json("POST", { results: wanted })), at(id)),
    ),
  previewTuning: async (id: string, tuning?: unknown) =>
    read<{ preview: TunePreview }>(await tunePreview.POST(request(`/api/admin/runs/${id}/tune/preview`, json("POST", { tuning })), at(id))),
  tune: async (id: string, tuning: unknown) =>
    read<{ groups: TunePreview["groups"] }>(await tune.PUT(request(`/api/admin/runs/${id}/tune`, json("PUT", { tuning })), at(id))),
  publish: async (id: string, isPublished: unknown) =>
    read<{ run: RunView }>(await publish.POST(request(`/api/admin/runs/${id}/publish`, json("POST", { isPublished })), at(id))),
  openResume: async (id: string) => readDownload(await resumeFile.GET(request(`/api/admin/resumes/${id}/file`), at(id))),
  shortlist: async (id: string, studentId: string, input: unknown = {}) =>
    read<{ entry: ShortlistEntryView }>(
      await shortlist.PUT(request(`/api/admin/jobs/${id}/shortlist/${studentId}`, json("PUT", input)), of(id, studentId)),
    ),
  unlist: async (id: string, studentId: string) =>
    read<{ studentId: string }>(
      await shortlist.DELETE(request(`/api/admin/jobs/${id}/shortlist/${studentId}`, { method: "DELETE" }), of(id, studentId)),
    ),
  outcomes: async (id: string) => read<JobOutcomes>(await outcomes.GET(request(`/api/admin/jobs/${id}/outcomes`), at(id))),
  recordOutcomes: async (id: string, input: unknown) =>
    read<OutcomeAnswer>(await outcomes.POST(request(`/api/admin/jobs/${id}/outcomes`, json("POST", input)), at(id))),
  exportList: async (id: string, format = "csv") =>
    readDownload(await exported.GET(request(`/api/admin/jobs/${id}/export?format=${format}`), at(id))),
};
