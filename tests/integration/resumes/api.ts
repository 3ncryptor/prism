import * as list from "@/app/api/resumes/route";
import * as one from "@/app/api/resumes/[id]/route";
import * as publish from "@/app/api/resumes/[id]/publish/route";
import * as report from "@/app/api/resumes/[id]/report/route";
import * as file from "@/app/api/resumes/[id]/file/route";
import * as review from "@/app/api/resumes/[id]/review/route";
import * as retry from "@/app/api/resumes/[id]/retry/route";
import type { Result } from "@/lib/http/result";
import type { AskedSkill, ResumeReading, ResumeView, ReviewView } from "@/lib/services/resumeService";
import { json, request, uploadForm } from "./session";

export interface Answer<T> {
  status: number;
  body: Result<T>;
}

async function read<T>(response: Response): Promise<Answer<T>> {
  return { status: response.status, body: await response.json() };
}

const at = (id: string) => ({ params: Promise.resolve({ id }) });
const none = { params: Promise.resolve({}) };

/** Calls the real route handlers, as whoever `signedIn` says. */
export const api = {
  list: async () => read<{ resumes: (ResumeView & { skillsWithoutProof: number })[] }>(await list.GET(request("/api/resumes"), none)),
  upload: async (...form: Parameters<typeof uploadForm>) =>
    read<{ resume: ResumeView; isNew: boolean }>(await list.POST(request("/api/resumes", uploadForm(...form)), none)),
  get: async (id: string) => read<{ resume: ResumeView; reading: ResumeReading | null }>(await one.GET(request(`/api/resumes/${id}`), at(id))),
  remove: async (id: string) => read<{ id: string }>(await one.DELETE(request(`/api/resumes/${id}`, { method: "DELETE" }), at(id))),
  publish: async (id: string, isPublished: unknown) =>
    read<{ resume: ResumeView }>(await publish.POST(request(`/api/resumes/${id}/publish`, json("POST", { isPublished })), at(id))),
  retry: async (id: string) => read<{ resume: ResumeView }>(await retry.POST(request(`/api/resumes/${id}/retry`, { method: "POST" }), at(id))),
  review: async (id: string) =>
    read<{ review: { review: ReviewView; toShow: AskedSkill[] } | null }>(await review.GET(request(`/api/resumes/${id}/review`), at(id))),
  askForReview: async (id: string) => read<object>(await review.POST(request(`/api/resumes/${id}/review`, { method: "POST" }), at(id))),
  file: async (id: string) => file.GET(request(`/api/resumes/${id}/file`), at(id)),
  report: async (id: string, body: unknown) =>
    read<{ isSaved: boolean }>(await report.POST(request(`/api/resumes/${id}/report`, json("POST", body)), at(id))),
};

/** The data of a good answer. */
export function dataOf<T>({ status, body }: Answer<T>): T {
  if (!body.ok) throw new Error(`Answered ${status}: ${body.error.code} ${body.error.message}`);
  return body.data;
}

export const codeOf = ({ status, body }: Answer<unknown>) => [status, body.ok ? "OK" : body.error.code];
