import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JobDots } from "@/app/admin/students/[id]/_components/JobDots";
import { StudentJobs } from "@/app/admin/students/[id]/_components/StudentJobs";
import { PlaceForm } from "@/app/admin/students/[id]/_components/PlaceForm";
import { headline, placementWords, reasonWords } from "@/app/admin/students/[id]/_components/studentWords";
import { UndoPlacement } from "@/app/admin/students/[id]/_components/UndoPlacement";
import { WhatHelps } from "@/app/admin/students/[id]/_components/WhatHelps";
import { Crumb } from "@/components/layout/Crumb";
import { PageHeader } from "@/components/layout/PageHeader";
import { PlacementChip } from "@/components/shared/PlacementChip";
import { ButtonLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { branchLabel } from "@/lib/config/branches";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { campusDay } from "@/lib/format/campusTime";
import { ApiError } from "@/lib/http/errors";
import { getStudentDetail, type StudentDetail } from "@/lib/services/studentDetailService";

export const metadata: Metadata = { title: "Student" };

/** `?place=` opens the form. O10: why this student is where they are, and what would help. Spec: buildPlan.md section 8.5. */
export default async function StudentPage({ params, searchParams }: PageProps<"/admin/students/[id]">) {
  const session = await requireRole("ADMIN");
  const detail = await loadStudent((await params).id, session.user.id);
  const { student, summary, jobs, placement } = detail;
  const reason = placement ? placementWords(placement) : reasonWords(detail);
  const isPlacing = (await searchParams).place !== undefined && !placement;

  return (
    <>
      <PageHeader
        title={
          <Crumb href="/admin/students" label="Students">
            {student.name}
          </Crumb>
        }
        summary={factsOf(detail)}
        actions={
          <>
            <PlacementChip status={student.status} />
            {placement?.isByHand && <UndoPlacement studentId={student.id} />}
            {!placement && !isPlacing && <ButtonLink href={`/admin/students/${student.id}?place=`}>Mark as placed</ButtonLink>}
          </>
        }
      />
      {isPlacing && <PlaceForm studentId={student.id} today={campusDay(new Date())} />}
      <section className="mt-8">
        <h2>{headline(detail)}</h2>
        {reason && <p className="mt-1 text-soft">{reason}</p>}
        {jobs.length > 0 && <JobDots summary={summary} />}
      </section>
      {jobs.length > 0 && !placement && (
        <section className="mt-11">
          <h2>What would help</h2>
          <WhatHelps help={detail.help} note={detail.note} />
        </section>
      )}
      {jobs.length > 0 && (
        <section className="mt-11">
          <h2 className="mb-2">Jobs</h2>
          <StudentJobs jobs={jobs} />
        </section>
      )}
    </>
  );
}

async function loadStudent(id: string, officerId: string): Promise<StudentDetail> {
  try {
    return await getStudentDetail(id, officerId);
  } catch (error) {
    if (error instanceof ApiError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

function factsOf({ student: { email, facts, isAvailable }, resumes }: StudentDetail): string {
  const roles = resumes.filter(({ isPublished }) => isPublished).map(({ role }) => RESUME_ROLES[role]);
  return [
    facts.branch ? branchLabel(facts.branch) : "Branch not given",
    facts.cgpa === null ? "CGPA not given" : `CGPA ${facts.cgpa}`,
    facts.batch && `graduating ${facts.batch}`,
    roles.length > 0 && `${roles.join(" and ")} resume`,
    email,
    !isAvailable && "not looking for a job now",
  ]
    .filter(Boolean)
    .join(", ");
}
