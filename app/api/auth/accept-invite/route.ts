import { publicRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { acceptInviteSchema } from "@/lib/schemas/officerInvite";
import { acceptInvite } from "@/lib/services/officerInviteService";

export const POST = publicRoute(async ({ request }) => {
  await acceptInvite(await readJson(request, acceptInviteSchema));
  return ok(null);
});
