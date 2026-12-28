import { csvResponse } from "@/lib/csv";
import { officerRoute } from "@/lib/http/apiRoute";
import { readValues } from "@/lib/http/errors";
import { studentFilterSchema } from "@/lib/schemas/studentList";
import { exportStudents } from "@/lib/services/studentListService";

/** The same filters as the list. */
export const GET = officerRoute(async ({ request, user }) => {
  const filter = readValues(Object.fromEntries(new URL(request.url).searchParams), studentFilterSchema);
  return csvResponse("students", await exportStudents(filter, user.id));
});
