import { officerRoute } from "@/lib/http/apiRoute";
import { readValues } from "@/lib/http/errors";
import { readPdfForm } from "@/lib/http/pdfForm";
import { ok } from "@/lib/http/result";
import { jobInputSchema } from "@/lib/schemas/job";
import { uploadJd } from "@/lib/services/jobService";

// The job runner works after the response is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

/** Multipart form with `title`, `role` and `file`. */
export const POST = officerRoute<{ id: string }>(async ({ request, params, user }) => {
  const { title, role, data } = await readPdfForm(request, (form) =>
    readValues({ title: form.get("title"), role: form.get("role") }, jobInputSchema),
  );
  return ok({ job: await uploadJd({ companyId: params.id, officerId: user.id, title, role, data }) }, 202);
});
