import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { roleCriteriaInputSchema } from "@/lib/schemas/roleCriteria";
import { saveRoleCriteria } from "@/lib/services/roleCriteriaService";

/** The usual criteria of one role. Jobs that exist keep theirs. */
export const PUT = officerRoute(async ({ request, user }) =>
  ok({ criteria: await saveRoleCriteria(await readJson(request, roleCriteriaInputSchema), user.id) }),
);
