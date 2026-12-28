import { z } from "zod";
import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { setJobOpen } from "@/lib/services/openJobService";

// Opening starts a job, which works after the response is sent.
export const maxDuration = 300;

const inputSchema = z.object({ isOpen: z.boolean() });

export const POST = officerRoute<{ id: string }>(async ({ request, params, user }) => {
  const { isOpen } = await readJson(request, inputSchema);
  await setJobOpen(params.id, isOpen, user.id);
  return ok({ isOpen });
});
