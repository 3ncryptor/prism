import { officerRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { getResult } from "@/lib/services/resultService";

export const GET = officerRoute<{ id: string; studentId: string }>(async ({ params }) =>
  ok({ result: await getResult(params.id, params.studentId) }),
);
