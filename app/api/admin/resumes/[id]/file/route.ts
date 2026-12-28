import { officerRoute } from "@/lib/http/apiRoute";
import { openResume } from "@/lib/services/resumeFileService";

/** The PDF, shown by the browser's own viewer. Its name is random, because students often name a file after themselves. */
export const GET = officerRoute<{ id: string }>(async ({ params, user }) => {
  const { name, data } = await openResume(params.id, user.id);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
});
