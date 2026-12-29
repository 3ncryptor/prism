import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { tunePreviewInputSchema } from "@/lib/schemas/tuning";
import { previewTuning } from "@/lib/services/tuneService";

/** What other numbers would do. Nothing is saved. */
export const POST = officerRoute<{ id: string }>(async ({ request, params, user }) =>
  ok({ preview: await previewTuning(params.id, (await readJson(request, tunePreviewInputSchema)).tuning, user.id) }),
);
