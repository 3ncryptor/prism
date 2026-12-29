import type { Metadata } from "next";
import { ResumeRow } from "@/app/student/_components/ResumeRow";
import { ResumeUpload } from "@/app/student/_components/ResumeUpload";
import { RefreshWhileReading } from "@/components/shared/RefreshWhileReading";
import { requireRole } from "@/lib/auth/guard";
import { isBeingRead, resumeRoleSchema } from "@/lib/schemas/resume";
import { listResumes } from "@/lib/services/resumeService";

export const metadata: Metadata = { title: "My resumes" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

function summarise(total: number, inUse: number): string {
  if (total === 0) return "You have no resume here yet";
  if (inUse === 0) return "No resume is in use, so companies can't be shown you";
  if (inUse === 1) return "Companies can be shown one resume";
  return `Companies can be shown ${inUse} resumes`;
}

/** S1. `?role=SDE` opens the form with that role chosen. */
export default async function MyResumesPage({ searchParams }: PageProps<"/student/resumes">) {
  const { user } = await requireRole("STUDENT");
  const { role } = await searchParams;
  const resumes = await listResumes(user.id);
  const rolesInUse = resumes.filter(({ isPublished }) => isPublished).map((resume) => resume.role);
  const isReading = resumes.some(isBeingRead);

  return (
    <>
      <h1>{isReading && rolesInUse.length === 0 ? "Prism is reading your resume" : summarise(resumes.length, rolesInUse.length)}</h1>
      {isReading && <RefreshWhileReading />}
      {resumes.length > 0 && (
        <ul className="mt-4">
          {resumes.map((resume) => (
            <ResumeRow key={resume.id} resume={resume} />
          ))}
        </ul>
      )}
      <ResumeUpload replaces={resumeRoleSchema.safeParse(role).data} rolesInUse={rolesInUse} />
    </>
  );
}
