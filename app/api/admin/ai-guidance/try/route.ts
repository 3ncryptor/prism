import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { guidanceInputSchema } from "@/lib/schemas/aiGuidance";
import { tryGuidance } from "@/lib/services/aiGuidanceService";

/** The samples take several requests to a model. */
export const maxDuration = 60;

export const POST = officerRoute(async ({ request, user }) => ok(await tryGuidance(await readJson(request, guidanceInputSchema), user.id)));
