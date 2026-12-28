import { studentRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { publishInputSchema } from "@/lib/schemas/resume";
import { publishResume } from "@/lib/services/resumeService";

export const maxDuration = 300;

export const POST = studentRoute<{ id: string }>(async ({ request, params, user }) => {
  const { isPublished } = await readJson(request, publishInputSchema);
  return ok({ resume: await publishResume(params.id, user.id, isPublished) });
});
