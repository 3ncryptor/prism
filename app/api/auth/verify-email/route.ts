import { z } from "zod";
import { publicRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { verifyEmail } from "@/lib/services/signupService";

const bodySchema = z.object({ token: z.string().min(1) });

export const POST = publicRoute(async ({ request }) => {
  const { token } = await readJson(request, bodySchema);
  await verifyEmail(token);
  return ok(null);
});
