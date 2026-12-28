import { z } from "zod";
import { publicRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { resetPassword } from "@/lib/services/passwordResetService";

const bodySchema = z.object({ token: z.string().min(1), newPassword: z.string().min(1) });

export const POST = publicRoute(async ({ request }) => {
  const { token, newPassword } = await readJson(request, bodySchema);
  await resetPassword(token, newPassword);
  return ok(null);
});
