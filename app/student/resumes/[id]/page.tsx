import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Upload } from "lucide-react";
import { ResumeStatus } from "@/app/student/_components/ResumeStatus";
import { ReadEntries } from "@/app/student/resumes/[id]/_components/ReadEntries";
import { ResumeMenu } from "@/app/student/resumes/[id]/_components/ResumeMenu";
import { ReviewBoard } from "@/app/student/resumes/[id]/_components/ReviewBoard";
import { ReportForm } from "@/app/student/resumes/[id]/_components/ReportForm";
import { RetryReading } from "@/app/student/resumes/[id]/_components/RetryReading";
import { SkillLists } from "@/app/student/resumes/[id]/_components/SkillLists";
import { RefreshWhileReading } from "@/components/shared/RefreshWhileReading";
import { ButtonLink } from "@/components/ui/Button";
import { Message, Status } from "@/components/ui/Status";
import { requireRole } from "@/lib/auth/guard";
import { cn } from "@/lib/cn";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { isBeingRead } from "@/lib/schemas/resume";
import { getResume, getReview, ResumeNotFoundError } from "@/lib/services/resumeService";

export const metadata: Metadata = { title: "One resume" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

async function load(id: string, studentId: string) {
  try {
    const [found, review] = await Promise.all([getResume(id, studentId), getReview(id, studentId)]);
    return { ...found, review };
  } catch (error) {
    if (error instanceof ResumeNotFoundError) notFound();
    throw error;
  }
}

/** S4. What to fix in one resume, and `?view=read` what Prism read from it. Spec: buildPlan.md section 8.8. */
export default async function ResumePage({ params, searchParams }: PageProps<"/student/resumes/[id]">) {
  const { user } = await requireRole("STUDENT");
  const { id } = await params;
  const isReadView = (await searchParams).view === "read";
  const { resume, reading, review } = await load(id, user.id);
  const isReading = isBeingRead(resume);
  const role = RESUME_ROLES[resume.role];

  return (
    <div data-wide={reading && !isReadView ? "" : undefined}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link href="/student/resumes" className="inline-flex min-h-(--control) items-center gap-1 text-soft">
          <ChevronLeft aria-hidden="true" className="size-4" /> Resumes
        </Link>
        <div className="flex items-center gap-2">
          <ResumeStatus resume={resume} />
          <ButtonLink href={`/student/resumes?role=${resume.role}`}>
            <Upload aria-hidden="true" /> New version
          </ButtonLink>
          <ResumeMenu id={id} isPublished={resume.isPublished} canUse={reading !== null} />
        </div>
      </div>
      <p className="text-soft [overflow-wrap:anywhere]">
        {role}, {resume.fileName}
      </p>
      {/* Always here, so a screen reader says when the reading ends. */}
      <p role="status" className={isReading ? "mt-1" : "visually-hidden"}>
        {isReading ? "Prism is reading this resume. It takes about 20 seconds, and you can leave this page." : "Reading finished."}
      </p>
      {isReading && <RefreshWhileReading />}
      {resume.status === "FAILED" && resume.error && (
        <>
          <Message tone="bad">{resume.error.message}</Message>
          {resume.error.canRetry && <RetryReading id={id} />}
        </>
      )}
      {!reading && <h1 className="visually-hidden">{role} resume</h1>}

      {reading && review && (
        <>
          {resume.needsCheck && (
            <p className="mt-4">
              <Status tone="warning">The layout was hard to read. Check that everything Prism read is right.</Status>
            </p>
          )}
          {resume.hasHiddenText && (
            <p className="mt-4">
              <Status tone="warning">
                This file has text that people can&apos;t see, such as white or tiny letters. Prism ignores it and tells the placement team.
              </Status>
            </p>
          )}
          <Views id={id} isReadView={isReadView} />
          {isReadView ? (
            <>
              <SkillLists skills={reading.skills} toShow={review.toShow} />
              <ReadEntries items={reading.items} />
            </>
          ) : (
            <ReviewBoard id={id} review={review.review} toShow={review.toShow} />
          )}
          <ReportForm id={id} entries={reading.items.map(({ itemKey, title }) => ({ itemKey, title }))} />
        </>
      )}
    </div>
  );
}

function Views({ id, isReadView }: { id: string; isReadView: boolean }) {
  const views = [
    { href: `/student/resumes/${id}`, label: "What to fix", isOpen: !isReadView },
    { href: `/student/resumes/${id}?view=read`, label: "What Prism read", isOpen: isReadView },
  ];
  return (
    <nav aria-label="This resume" className="mt-4 mb-8 inline-flex gap-1 rounded-lg bg-sunk p-1">
      {views.map(({ href, label, isOpen }) => (
        <Link
          key={href}
          href={href}
          aria-current={isOpen ? "page" : undefined}
          className={cn(
            "flex min-h-[calc(var(--control)-4px)] items-center rounded-md px-4 text-soft no-underline transition-colors duration-150 hover:text-ink hover:no-underline",
            "aria-[current]:bg-float aria-[current]:font-medium aria-[current]:text-ink aria-[current]:shadow-low",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
