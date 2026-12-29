import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { tuneInputSchema } from "@/lib/schemas/tuning";
import { applyTuning } from "@/lib/services/tuneService";

/** Ranks the run again with these numbers. The earlier numbers give back the earlier result. */
export const PUT = officerRoute<{ id: string }>(async ({ request, params, user }) =>
  ok(await applyTuning(params.id, (await readJson(request, tuneInputSchema)).tuning, user.id)),
);
