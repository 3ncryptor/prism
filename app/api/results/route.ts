import { studentRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { listOwnResults } from "@/lib/services/studentResultService";

export const GET = studentRoute(async ({ user }) => ok({ results: await listOwnResults(user.id) }));
