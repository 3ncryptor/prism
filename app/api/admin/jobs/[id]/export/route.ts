import { officerRoute } from "@/lib/http/apiRoute";
import { readValues } from "@/lib/http/errors";
import { exportQuerySchema } from "@/lib/schemas/shortlist";
import { exportShortlist } from "@/lib/services/exportService";

export const GET = officerRoute<{ id: string }>(async ({ request, params, user }) => {
  const { format } = readValues(Object.fromEntries(new URL(request.url).searchParams), exportQuerySchema);
  const { fileName, csv } = await exportShortlist(params.id, user.id);
  if (format === "print") {
    // A page of the app, because API answers may hold no styles (next.config.ts).
    return new Response(null, { status: 303, headers: { Location: `/admin/jobs/${encodeURIComponent(params.id)}/shortlist/print` } });
  }
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
});
