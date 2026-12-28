import type { Metadata } from "next";
import { StudentFilters } from "@/app/admin/students/_components/StudentFilters";
import { StudentTable } from "@/app/admin/students/_components/StudentTable";
import { toQuery } from "@/app/admin/students/_components/query";
import { PageHeader } from "@/components/layout/PageHeader";
import { DownloadLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { studentFilterSchema } from "@/lib/schemas/studentList";
import { getSkills } from "@/lib/services/skillService";
import { listStudents } from "@/lib/services/studentListService";

export const metadata: Metadata = { title: "Students" };

/** O9. The filters are in the address, so a view can be kept or shared. Spec: buildPlan.md section 8.5. */
export default async function StudentsPage({ searchParams }: PageProps<"/admin/students">) {
  await requireRole("ADMIN");
  const parsed = studentFilterSchema.safeParse(await searchParams);
  // An address changed by hand. Showing everyone is more use than an error.
  const filter = parsed.success ? parsed.data : studentFilterSchema.parse({});
  const [list, skills] = await Promise.all([listStudents(filter), getSkills()]);
  const query = toQuery(filter);

  return (
    <>
      <PageHeader title="Students" actions={<DownloadLink href={`/api/admin/students/export?${query}`}>Export CSV</DownloadLink>} />
      <StudentFilters
        filter={filter}
        counts={list.counts}
        hasShortlists={list.hasShortlists}
        skills={skills.map(({ name, label }) => ({ name, label })).sort((a, b) => a.label.localeCompare(b.label))}
      />
      {/* A new filter starts a new list, without the rows and ticks of the old one. */}
      <StudentTable key={query} query={query} first={list} filter={filter} />
    </>
  );
}
