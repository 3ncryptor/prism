import type { Metadata } from "next";
import { StudentDots } from "@/app/admin/students/_components/StudentDots";
import { StudentFilters } from "@/app/admin/students/_components/StudentFilters";
import { StudentTable } from "@/app/admin/students/_components/StudentTable";
import { describeFilter } from "@/app/admin/students/_components/describeFilter";
import { toQuery } from "@/app/admin/students/_components/query";
import { PageHeader } from "@/components/layout/PageHeader";
import { DownloadLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { studentFilterSchema } from "@/lib/schemas/studentList";
import { getSkills } from "@/lib/services/skillService";
import { listStudents, type StudentList } from "@/lib/services/studentListService";

export const metadata: Metadata = { title: "Students" };

/** With a search or filter, the counts are only of the students found. */
function titleOf({ ALL, PLACED }: StudentList["counts"], isNarrowed: boolean): string {
  if (isNarrowed) return `${ALL} ${ALL === 1 ? "student" : "students"} found, ${PLACED} placed`;
  return ALL === 0 ? "Students" : `${PLACED} of ${ALL} students are placed`;
}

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
      <PageHeader
        title={titleOf(list.counts, Boolean(describeFilter({ ...filter, view: "ALL" })))}
        actions={<DownloadLink href={`/api/admin/students/export?${query}`}>Export CSV</DownloadLink>}
      />
      {list.counts.ALL > 0 && (
        <div className="mt-5">
          <StudentDots filter={filter} counts={list.counts} />
        </div>
      )}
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
