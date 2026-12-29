import { officerRoute } from "@/lib/http/apiRoute";
import { ApiError, readValues } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { INSIGHT_VIEWS, insightFilterSchema } from "@/lib/schemas/insights";
import { getInsights } from "@/lib/services/insightsService";

export const GET = officerRoute<{ view: string }>(async ({ request, params }) => {
  const view = INSIGHT_VIEWS.find((name) => name === params.view);
  if (!view) throw new ApiError("NOT_FOUND", "This page of Insights does not exist.");
  const filter = readValues(Object.fromEntries(new URL(request.url).searchParams), insightFilterSchema);
  return ok(await getInsights(view, filter));
});
