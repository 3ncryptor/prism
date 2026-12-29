import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { guidanceInputSchema } from "@/lib/schemas/aiGuidance";
import { applyGuidance } from "@/lib/services/aiGuidanceService";

/** Makes guidance that passed its trial the next version. Going back to an old one is the same. */
export const POST = officerRoute(async ({ request, user }) => {
  await applyGuidance(await readJson(request, guidanceInputSchema), user.id);
  return ok({});
});
