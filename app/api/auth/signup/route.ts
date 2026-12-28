import { z } from "zod";
import { publicRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { getClientIp } from "@/lib/http/getClientIp";
import { ok } from "@/lib/http/result";
import { checkSignupLimit } from "@/lib/services/rateLimitService";
import { registerUser } from "@/lib/services/signupService";

const bodySchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(200),
  email: z.email("Enter a valid email"),
  password: z.string().min(1, "Enter a password"),
});

const MESSAGE = "Check your email to verify your account.";

export const POST = publicRoute(async ({ request }) => {
  const { name, email, password } = await readJson(request, bodySchema);
  await checkSignupLimit(email, getClientIp(request));
  await registerUser(name, email, password);
  return ok({ message: MESSAGE });
});
