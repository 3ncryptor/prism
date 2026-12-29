import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { acceptInputSchema } from "@/lib/schemas/runResult";
import { acceptNewResults, listNewResults } from "@/lib/services/newResultService";

type Params = { id: string };

export const GET = officerRoute<Params>(async ({ params }) => ok({ results: await listNewResults(params.id) }));

/** Accepts the named results into the published run. */
export const POST = officerRoute<Params>(async ({ request, params, user }) =>
  ok(await acceptNewResults(params.id, await readJson(request, acceptInputSchema), user.id)),
);
