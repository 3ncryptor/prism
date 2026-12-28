import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RefreshWhileReading } from "@/components/shared/RefreshWhileReading";
import { ResumeStatus } from "@/app/student/_components/ResumeStatus";
import { ReadEntries } from "@/app/student/resumes/[id]/_components/ReadEntries";
import { ReportForm } from "@/app/student/resumes/[id]/_components/ReportForm";
import { ResumeActions } from "@/app/student/resumes/[id]/_components/ResumeActions";
import { SkillLists } from "@/app/student/resumes/[id]/_components/SkillLists";
import { PageHeader } from "@/components/layout/PageHeader";
import { Message, Status } from "@/components/ui/Status";
import { requireRole } from "@/lib/auth/guard";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { isBeingRead } from "@/lib/schemas/resume";
import { getResume, ResumeNotFoundError } from "@/lib/services/resumeService";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "One resume" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

async function load(id: string, studentId: string) {
  try {
    return await getResume(id, studentId);
  } catch (error) {
    if (error instanceof ResumeNotFoundError) notFound();
    throw error;
  }
}

/** S4. What Prism read from one resume. Spec: buildPlan.md section 8.8. */
export default async function ResumePage({ params }: PageProps<"/student/resumes/[id]">) {
  const { user } = await requireRole("STUDENT");
  const { resume, reading } = await load((await params).id, user.id);
  const isReading = isBeingRead(resume);
  const alsoSuits = resume.suggestedRoles.filter((role) => role !== resume.role);

  return (
    <div className={styles.page}>
      <p>
        <Link href="/student">My resumes</Link>
      </p>
      <PageHeader title={RESUME_ROLES[resume.role]} summary={resume.fileName} actions={<ResumeStatus resume={resume} />} />
      {/* Always here, so a screen reader says when the reading ends. */}
      <p role="status" className={isReading ? "muted" : "visually-hidden"}>
        {isReading ? "Prism is reading this resume. It takes about 20 seconds, and you can leave this page." : "Reading finished."}
      </p>
      {isReading && <RefreshWhileReading />}
      {resume.status === "FAILED" && resume.error && <Message tone="bad">{resume.error.message}</Message>}

      {reading && (
        <>
          {resume.needsCheck && (
            <p>
              <Status tone="warning">The layout was hard to read. Check that everything below is right.</Status>
            </p>
          )}
          {resume.hasHiddenText && (
            <p>
              <Status tone="warning">
                This file has text that people can&apos;t see, such as white or tiny letters. Prism ignores it and tells the
                placement cell.
              </Status>
            </p>
          )}
          {alsoSuits.length > 0 && (
            <p>
              Prism thinks it also suits {new Intl.ListFormat("en").format(alsoSuits.map((role) => RESUME_ROLES[role]))} jobs. You are matched
              with every job either way.
            </p>
          )}
          <SkillLists skills={reading.skills} />
          <ReadEntries items={reading.items} />
        </>
      )}

      <ResumeActions
        id={resume.id}
        role={resume.role}
        isPublished={resume.isPublished}
        canUse={reading !== null}
        canRetry={resume.status === "FAILED" && resume.error?.canRetry === true}
      />
      {reading && <ReportForm id={resume.id} entries={reading.items.map(({ itemKey, title }) => ({ itemKey, title }))} />}
    </div>
  );
}
