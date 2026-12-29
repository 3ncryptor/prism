import { officerRoute } from "@/lib/http/apiRoute";
import { readJson } from "@/lib/http/errors";
import { jsonLines } from "@/lib/http/jsonLines";
import { ok } from "@/lib/http/result";
import { askInputSchema } from "@/lib/schemas/assistant";
import { askAssistant, getThread } from "@/lib/services/assistantService";

/** The answer arrives while the officer waits, at most 90 seconds. */
export const maxDuration = 120;

type Params = { id: string };

/** The officer's last conversation about this job, and how many questions are left. */
export const GET = officerRoute<Params>(async ({ params, user }) => ok(await getThread(params.id, user.id)));

/** A question. It answers in JSON lines (AssistantEvent in assistantService.ts), or with a normal error. */
export const POST = officerRoute<Params>(async ({ request, params, user }) => {
  const input = await readJson(request, askInputSchema);
  const panel = new AbortController();
  const events = await askAssistant(params.id, input, user.id, AbortSignal.any([request.signal, panel.signal]));
  return jsonLines(events, () => panel.abort());
});
