import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { outcomeInputSchema } from "@/lib/schemas/shortlist";
import { getOutcomes, recordOutcomes } from "@/lib/services/outcomeService";

type Params = { id: string };

export const GET = officerRoute<Params>(async ({ params }) => ok(await getOutcomes(params.id)));

export const POST = officerRoute<Params>(async ({ request, params, user }) => {
  const input = await readJson(request, outcomeInputSchema);
  return ok(await recordOutcomes(params.id, input, user.id));
});
