import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CompanyHabits } from "@/app/admin/companies/[id]/_components/CompanyHabits";
import { CompanyNotes } from "@/app/admin/companies/[id]/_components/CompanyNotes";
import { CompanyStops } from "@/app/admin/companies/[id]/_components/CompanyStops";
import { JobList } from "@/app/admin/companies/[id]/_components/JobList";
import { JobUploadForm } from "@/app/admin/companies/[id]/_components/JobUploadForm";
import { RefreshWhileReading } from "@/components/shared/RefreshWhileReading";
import { Crumb } from "@/components/layout/Crumb";
import { PageHeader } from "@/components/layout/PageHeader";
import { ButtonLink } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth/guard";
import { CompanyNotFoundError, getCompany, type CompanyDetail } from "@/lib/services/companyService";
import { isWorking } from "@/lib/services/draftStage";

export const metadata: Metadata = { title: "Company" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

async function load(id: string) {
  try {
    return await getCompany(id);
  } catch (error) {
    if (error instanceof CompanyNotFoundError) notFound();
    throw error;
  }
}

function summarise(jobs: CompanyDetail["jobs"]): string {
  if (jobs.length === 0) return "No jobs yet. Upload the first job description, and Prism drafts the criteria.";
  const open = jobs.filter(({ isOpen }) => isOpen).length;
  const sent = jobs.reduce((sum, job) => sum + job.sent, 0);
  const offers = jobs.reduce((sum, job) => sum + job.offers, 0);
  const outcome = sent > 0 && `, ${sent} ${sent === 1 ? "student" : "students"} sent, ${offers} ${offers === 1 ? "offer" : "offers"}`;
  return `${jobs.length} ${jobs.length === 1 ? "job" : "jobs"}, ${open} open${outcome || ""}`;
}

/** O2. `?upload=` opens the form. Spec: buildPlan.md section 8. */
export default async function CompanyPage({ params, searchParams }: PageProps<"/admin/companies/[id]">) {
  await requireRole("ADMIN");
  const { company, jobs, habits, stops } = await load((await params).id);
  const isUploading = (await searchParams).upload !== undefined;
  const drafting = jobs.filter(({ stage }) => isWorking(stage)).length;
  const path = `/admin/companies/${company.id}`;

  return (
    <>
      <PageHeader
        title={
          <Crumb href="/admin/companies" label="Companies">
            {company.name}
          </Crumb>
        }
        summary={summarise(jobs)}
        actions={
          jobs.length > 0 &&
          !isUploading && (
            <ButtonLink look="main" href={`${path}?upload=`}>
              Upload JD (PDF)
            </ButtonLink>
          )
        }
      />
      {(isUploading || jobs.length === 0) && <JobUploadForm companyId={company.id} cancelTo={isUploading ? path : undefined} />}
      {/* Always here, so a screen reader says when the drafts are ready. */}
      <p role="status" className="visually-hidden">
        {drafting > 0 ? `Prism is drafting the criteria of ${drafting === 1 ? "1 job" : `${drafting} jobs`}.` : "No criteria are being drafted."}
      </p>
      {drafting > 0 && <RefreshWhileReading />}
      {jobs.length > 0 && <JobList jobs={jobs} now={new Date()} />}
      <div className="mt-12 grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] gap-x-12 gap-y-12">
        {habits && <CompanyHabits name={company.name} habits={habits} />}
        {stops.length > 0 && <CompanyStops stops={stops} />}
        <CompanyNotes companyId={company.id} notes={company.notes} />
      </div>
    </>
  );
}
