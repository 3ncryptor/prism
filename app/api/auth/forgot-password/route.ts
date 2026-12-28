import { z } from "zod";
import { publicRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { getClientIp } from "@/lib/http/getClientIp";
import { ok } from "@/lib/http/result";
import { requestPasswordReset } from "@/lib/services/passwordResetService";
import { checkForgotPasswordLimit } from "@/lib/services/rateLimitService";

const bodySchema = z.object({ email: z.email("Enter a valid email") });

/** The same for every email, so this can't be used to find out who has an account. */
const MESSAGE = "If that email address is registered, a password reset link has been sent.";

export const POST = publicRoute(async ({ request }) => {
  const { email } = await readJson(request, bodySchema);
  await checkForgotPasswordLimit(email, getClientIp(request));
  await requestPasswordReset(email);
  return ok({ message: MESSAGE });
});
