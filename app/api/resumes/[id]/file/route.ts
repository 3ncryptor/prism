import { studentRoute } from "@/lib/http/apiRoute";
import { pdfResponse } from "@/lib/http/pdfResponse";
import { openOwnResume } from "@/lib/services/resumeFileService";

export const GET = studentRoute<{ id: string }>(async ({ params, user }) => pdfResponse(await openOwnResume(params.id, user.id)));
