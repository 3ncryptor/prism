import { studentRoute } from "@/lib/http/apiRoute";
import { ok } from "@/lib/http/result";
import { askForReview, getReview } from "@/lib/services/resumeService";

// The job runner works after the response is sent.
export const maxDuration = 300;

type Params = { id: string };

/** What the student could fix, or how far it is. Null before the resume was read. */
export const GET = studentRoute<Params>(async ({ params, user }) => ok({ review: await getReview(params.id, user.id) }));

/** Asks for a review that is missing. */
export const POST = studentRoute<Params>(async ({ params, user }) => {
  await askForReview(params.id, user.id);
  return ok({}, 202);
});
