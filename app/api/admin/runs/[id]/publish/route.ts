import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { publishRunInputSchema } from "@/lib/schemas/run";
import { publishRun } from "@/lib/services/runService";

// The answer looks at the run, which may start its runner again after the response is sent.
export const maxDuration = 300;

export const POST = officerRoute<{ id: string }>(async ({ request, params, user }) => {
  const { isPublished } = await readJson(request, publishRunInputSchema);
  return ok({ run: await publishRun(params.id, isPublished, user.id) });
});
