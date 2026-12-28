import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { previewInputSchema } from "@/lib/schemas/checklist";
import { previewRules } from "@/lib/services/checklistService";

export const POST = officerRoute<{ id: string }>(async ({ request, params, user }) => {
  const { rules } = await readJson(request, previewInputSchema);
  return ok({ preview: await previewRules(params.id, rules, user.id) });
});
