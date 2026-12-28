import { z } from "zod";
import { accountRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { changePassword, withPasswordCheck } from "@/lib/services/accountService";

const bodySchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password."),
  newPassword: z.string().min(1, "Enter a new password."),
});

/** Signs the person out everywhere, so they sign in again with the new password. */
export const POST = accountRoute(async ({ request, user }) => {
  const { currentPassword, newPassword } = await readJson(request, bodySchema);
  await withPasswordCheck(user.id, () => changePassword(user.id, currentPassword, newPassword));
  return ok(null);
});
