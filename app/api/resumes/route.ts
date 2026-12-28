import { studentRoute } from "@/lib/http/apiRoute";
import { ApiError } from "@/lib/http/errors";
import { readPdfForm } from "@/lib/http/pdfForm";
import { ok } from "@/lib/http/result";
import { resumeRoleSchema } from "@/lib/schemas/resume";
import { listResumes, uploadResume } from "@/lib/services/resumeService";

// The job runner works after the response is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

function readRole(form: FormData) {
  const role = resumeRoleSchema.safeParse(form.get("role"));
  if (role.success) return { role: role.data };
  const { message } = role.error.issues[0];
  throw new ApiError("INVALID", message, { role: message });
}

export const GET = studentRoute(async ({ user }) => ok({ resumes: await listResumes(user.id) }));

export const POST = studentRoute(async ({ request, user }) => {
  const { resume, isNew } = await uploadResume({ studentId: user.id, ...(await readPdfForm(request, readRole)) });
  return ok({ resume, isNew }, isNew ? 202 : 200);
});
