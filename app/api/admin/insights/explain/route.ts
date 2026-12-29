import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { explainInputSchema } from "@/lib/schemas/insights";
import { explainGroup } from "@/lib/services/exploreService";

export const POST = officerRoute(async ({ request }) => ok(await explainGroup(await readJson(request, explainInputSchema))));
