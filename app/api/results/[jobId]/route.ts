import { studentRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { getOwnResult } from "@/lib/services/studentResultService";

/** One published result of the student, with the names on the shortlist when they are shown. */
export const GET = studentRoute<{ jobId: string }>(async ({ params, user }) => ok({ result: await getOwnResult(params.jobId, user.id) }));
