import { studentRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { deleteResume, getResume } from "@/lib/services/resumeService";

// A visit may restart the job runner, which works after the response is sent.
export const maxDuration = 300;

type Params = { id: string };

export const GET = studentRoute<Params>(async ({ params, user }) => ok(await getResume(params.id, user.id)));

export const DELETE = studentRoute<Params>(async ({ params, user }) => {
  await deleteResume(params.id, user.id);
  return ok({ id: params.id });
});
