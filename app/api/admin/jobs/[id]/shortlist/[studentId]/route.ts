import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { shortlistInputSchema } from "@/lib/schemas/shortlist";
import { removeEntry, saveEntry } from "@/lib/services/shortlistService";

type Params = { id: string; studentId: string };

export const PUT = officerRoute<Params>(async ({ request, params, user }) => {
  const input = await readJson(request, shortlistInputSchema);
  return ok({ entry: await saveEntry(params.id, params.studentId, input, user.id) });
});

export const DELETE = officerRoute<Params>(async ({ params, user }) => {
  await removeEntry(params.id, params.studentId, user.id);
  return ok({ studentId: params.studentId });
});
