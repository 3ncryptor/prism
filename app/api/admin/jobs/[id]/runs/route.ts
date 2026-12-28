import { officerRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { startRun } from "@/lib/services/runService";

// The runner works on after the response is sent.
export const maxDuration = 300;

export const POST = officerRoute<{ id: string }>(async ({ params, user }) =>
  ok({ run: await startRun(params.id, user.id) }, 202),
);
