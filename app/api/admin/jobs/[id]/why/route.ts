import { officerRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { getWhy } from "@/lib/services/whyService";

/** Where the students of this job were lost, and what would change it. */
export const GET = officerRoute<{ id: string }>(async ({ params, user }) => ok({ why: await getWhy(params.id, user.id) }));
