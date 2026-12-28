import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { approveInputSchema } from "@/lib/schemas/checklist";
import { approveChecklist } from "@/lib/services/checklistService";

export const POST = officerRoute<{ id: string }>(async ({ request, params, user }) => {
  const seen = await readJson(request, approveInputSchema);
  return ok({ checklist: await approveChecklist(params.id, seen, user.id) });
});
