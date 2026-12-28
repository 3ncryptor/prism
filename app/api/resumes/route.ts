import { MAX_FILE_BYTES } from "@/lib/files/store";
import { studentRoute } from "@/lib/http/apiRoute";
import { ApiError } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { resumeRoleSchema } from "@/lib/schemas/resume";
import { listResumes, uploadResume } from "@/lib/services/resumeService";

// The job runner works after the response is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

/** Room for the other parts of the form. */
const MAX_BODY_BYTES = MAX_FILE_BYTES + 100_000;

function invalid(field: string, message: string): ApiError {
  return new ApiError("INVALID", message, { [field]: message });
}

/** Multipart form with `role` and `file`. The size is checked first, so a huge body is not read into memory. */
async function readUpload(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) throw invalid("file", "The file is larger than 4 MB.");
  const form = await request.formData().catch(() => null);
  if (!form) throw new ApiError("INVALID", "Send the resume as a form with a role and a file.");

  const role = resumeRoleSchema.safeParse(form.get("role"));
  if (!role.success) throw invalid("role", role.error.issues[0].message);
  const file = form.get("file");
  if (!(file instanceof File)) throw invalid("file", "Choose a PDF file.");
  return { role: role.data, fileName: file.name, data: new Uint8Array(await file.arrayBuffer()) };
}

export const GET = studentRoute(async ({ user }) => ok({ resumes: await listResumes(user.id) }));

export const POST = studentRoute(async ({ request, user }) => {
  const { resume, isNew } = await uploadResume({ studentId: user.id, ...(await readUpload(request)) });
  return ok({ resume, isNew }, isNew ? 202 : 200);
});
