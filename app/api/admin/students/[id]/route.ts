import { officerRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { getStudentDetail } from "@/lib/services/studentDetailService";

/** One student in every job, and what would have helped. */
export const GET = officerRoute<{ id: string }>(async ({ params, user }) => ok(await getStudentDetail(params.id, user.id)));
