import type { Metadata } from "next";
import { RefreshWhileReading } from "@/app/student/_components/RefreshWhileReading";
import { ResumeRow } from "@/app/student/_components/ResumeRow";
import { ResumeUpload } from "@/app/student/_components/ResumeUpload";
import { PageHeader } from "@/components/layout/PageHeader";
import { ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { requireRole } from "@/lib/auth/guard";
import { isBeingRead, resumeRoleSchema } from "@/lib/schemas/resume";
import { listResumes } from "@/lib/services/resumeService";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "My resumes" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

function summarise(inUse: number): string {
  if (inUse === 0) return "No resume is in use, so companies can't be shown you.";
  if (inUse === 1) return "1 resume is in use. Prism checks it for every open job.";
  return `${inUse} resumes are in use. Prism checks them for every open job.`;
}

/** S1. `?upload=` opens the form, and `?upload=SDE` opens it with that role chosen. */
export default async function MyResumesPage({ searchParams }: PageProps<"/student">) {
  const { user } = await requireRole("STUDENT");
  const { upload } = await searchParams;
  const resumes = await listResumes(user.id);
  const rolesInUse = resumes.filter(({ isPublished }) => isPublished).map(({ role }) => role);

  if (resumes.length === 0) {
    return (
      <>
        <PageHeader title="My resumes" summary="You have no resume here yet. Upload one and Prism checks it for every open job." />
        <ResumeUpload rolesInUse={[]} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="My resumes" summary={resumes.some(isBeingRead) && rolesInUse.length === 0 ? undefined : summarise(rolesInUse.length)} />
      {resumes.some(isBeingRead) && <RefreshWhileReading />}
      <ul className={styles.list}>
        {resumes.map((resume) => (
          <ResumeRow key={resume.id} resume={resume} />
        ))}
      </ul>
      {upload === undefined ? (
        <FormActions>
          <ButtonLink look="main" href="/student?upload=">
            Upload a resume
          </ButtonLink>
        </FormActions>
      ) : (
        <ResumeUpload replaces={resumeRoleSchema.safeParse(upload).data} rolesInUse={rolesInUse} />
      )}
    </>
  );
}
