import { officerRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { removeView } from "@/lib/services/exploreService";

export const DELETE = officerRoute<{ id: string }>(async ({ params, user }) => {
  await removeView(user.id, params.id);
  return ok({ id: params.id });
});
