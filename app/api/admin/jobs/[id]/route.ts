import { officerRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { getJob } from "@/lib/services/jobService";

// A visit may restart the job runner, which works after the response is sent.
export const maxDuration = 300;

/** The job, its company and its current checklist. Feature 4.3 adds the latest run. */
export const GET = officerRoute<{ id: string }>(async ({ params }) => ok(await getJob(params.id)));
