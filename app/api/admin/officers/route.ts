import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { getClientIp } from "@/lib/http/getClientIp";
import { ok } from "@/lib/http/result";
import { inviteInputSchema } from "@/lib/schemas/officerInvite";
import { inviteOfficer, listOfficers } from "@/lib/services/officerInviteService";
import { checkInviteLimit } from "@/lib/services/rateLimitService";

export const GET = officerRoute(async () => ok(await listOfficers()));

/** Sends an invitation. */
export const POST = officerRoute(async ({ request, user }) => {
  const { email } = await readJson(request, inviteInputSchema);
  await checkInviteLimit(email, getClientIp(request));
  await inviteOfficer(email, user.id);
  return ok({ email }, 201);
});
