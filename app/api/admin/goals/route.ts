import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { goalsSchema } from "@/lib/schemas/goals";
import { saveGoals } from "@/lib/services/goalService";

/** All four at once. They are read with Today. */
export const PUT = officerRoute(async ({ request, user }) => ok({ goals: await saveGoals(await readJson(request, goalsSchema), user.id) }));
