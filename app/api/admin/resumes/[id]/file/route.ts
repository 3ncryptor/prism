import { officerRoute } from "@/lib/http/apiRoute";
import { pdfResponse } from "@/lib/http/pdfResponse";
import { openResume } from "@/lib/services/resumeFileService";

/** The PDF. Its name is random, because students often name a file after themselves. */
export const GET = officerRoute<{ id: string }>(async ({ params, user }) => pdfResponse(await openResume(params.id, user.id)));
