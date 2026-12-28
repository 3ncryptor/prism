import { studentRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { reportInputSchema } from "@/lib/schemas/resume";
import { reportReading } from "@/lib/services/resumeService";

export const POST = studentRoute<{ id: string }>(async ({ request, params, user }) => {
  await reportReading(params.id, user.id, await readJson(request, reportInputSchema));
  return ok({ isSaved: true }, 201);
});
