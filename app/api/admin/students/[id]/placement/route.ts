import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { placementInputSchema } from "@/lib/schemas/placement";
import { placeStudent, undoPlacement } from "@/lib/services/placementService";

type Params = { id: string };

/** A job found outside Prism. An offer from a job here is recorded in the outcomes of that job. */
export const PUT = officerRoute<Params>(async ({ request, params, user }) => {
  const input = await readJson(request, placementInputSchema);
  const { company, role, lakhs, placedOn } = await placeStudent(params.id, input, user.id);
  return ok({ placement: { company, role, lakhs, placedOn } });
});

export const DELETE = officerRoute<Params>(async ({ params, user }) => {
  await undoPlacement(params.id, user.id);
  return ok({ studentId: params.id });
});
