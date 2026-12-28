import { z } from "zod";
import { publicRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { getClientIp } from "@/lib/http/getClientIp";
import { ok } from "@/lib/http/result";
import { checkResendVerificationLimit } from "@/lib/services/rateLimitService";
import { resendVerification } from "@/lib/services/signupService";

const bodySchema = z.object({ email: z.email("Enter a valid email") });

/** The same for every email, so this can't be used to find out who has an account. */
const MESSAGE = "If that account needs verifying, we've sent a new link.";

export const POST = publicRoute(async ({ request }) => {
  const { email } = await readJson(request, bodySchema);
  await checkResendVerificationLimit(email, getClientIp(request));
  await resendVerification(email);
  return ok({ message: MESSAGE });
});
