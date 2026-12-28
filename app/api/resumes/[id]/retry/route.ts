import { studentRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { retryResume } from "@/lib/services/resumeService";

// The job runner works after the response is sent.
export const maxDuration = 300;

export const POST = studentRoute<{ id: string }>(async ({ params, user }) =>
  ok({ resume: await retryResume(params.id, user.id) }, 202),
);
