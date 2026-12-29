import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { settleInputSchema } from "@/lib/schemas/settlement";
import { settleResult, unsettleResult } from "@/lib/services/settlementService";

type Params = { id: string; studentId: string };

/** An officer's answer for a student in Needs a look. */
export const PUT = officerRoute<Params>(async ({ request, params, user }) => {
  const input = await readJson(request, settleInputSchema);
  return ok({ settled: await settleResult(params.id, params.studentId, input, user.id) });
});

export const DELETE = officerRoute<Params>(async ({ params, user }) => {
  await unsettleResult(params.id, params.studentId, user.id);
  return ok({ studentId: params.studentId });
});
