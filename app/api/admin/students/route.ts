import { officerRoute } from "@/lib/http/apiRoute";
import { readValues } from "@/lib/http/errors";
import { ok } from "@/lib/http/result";
import { studentPageSchema } from "@/lib/schemas/studentList";
import { listStudents } from "@/lib/services/studentListService";

export const GET = officerRoute(async ({ request }) => {
  const { cursor, ...filter } = readValues(Object.fromEntries(new URL(request.url).searchParams), studentPageSchema);
  return ok(await listStudents(filter, cursor));
});
