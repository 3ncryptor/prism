import { officerRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { getRun } from "@/lib/services/runService";

// Looking at a run also starts its runner again, which works on after the response is sent.
export const maxDuration = 300;

export const GET = officerRoute<{ id: string }>(async ({ params }) => ok({ run: await getRun(params.id) }));
