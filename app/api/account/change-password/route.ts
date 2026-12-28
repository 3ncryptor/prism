import { z } from "zod";
import { studentRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { changePassword, IncorrectPasswordError } from "@/lib/services/profileService";
import { reservePasswordCheck } from "@/lib/services/rateLimitService";

const bodySchema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(1) });

/** Signs the student out everywhere, so they sign in again with the new password. */
export const POST = studentRoute(async ({ request, user }) => {
  const { currentPassword, newPassword } = await readJson(request, bodySchema);

  const releaseAttempt = await reservePasswordCheck(user.id);
  try {
    await changePassword(user.id, currentPassword, newPassword);
  } catch (error) {
    if (!(error instanceof IncorrectPasswordError)) await releaseAttempt();
    throw error;
  }
  await releaseAttempt();
  return ok(null);
});
