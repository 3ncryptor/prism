import { officerRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { retryDraft } from "@/lib/services/jobService";

// The job runner works after the response is sent.
export const maxDuration = 300;

export const POST = officerRoute<{ id: string }>(async ({ params }) => ok({ job: await retryDraft(params.id) }, 202));
