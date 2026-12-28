import { officerRoute } from "@/lib/http/apiRoute";
import { readValues } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { resultsQuerySchema } from "@/lib/schemas/runResult";
import { getResults } from "@/lib/services/resultService";

export const GET = officerRoute<{ id: string }>(async ({ request, params }) => {
  const query = readValues(Object.fromEntries(new URL(request.url).searchParams), resultsQuerySchema);
  return ok(await getResults(params.id, query));
});
