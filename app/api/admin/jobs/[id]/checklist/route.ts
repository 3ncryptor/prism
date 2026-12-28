import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { checklistInputSchema } from "@/lib/schemas/checklist";
import { saveChecklist } from "@/lib/services/checklistService";

export const PUT = officerRoute<{ id: string }>(async ({ request, params, user }) => {
  const input = await readJson(request, checklistInputSchema);
  return ok({ checklist: await saveChecklist(params.id, input, user.id) });
});
