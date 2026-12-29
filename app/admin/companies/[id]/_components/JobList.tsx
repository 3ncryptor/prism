import Link from "next/link";
import { StageStatus } from "@/app/admin/_components/StageStatus";
import { RetryDraft } from "@/app/admin/_components/RetryDraft";
import { ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Table } from "@/components/ui/Table";
import { timeAgo } from "@/lib/format/timeAgo";
import type { CompanyDetail } from "@/lib/services/companyService";
import type { JobView } from "@/lib/services/jobService";

export function JobList({ jobs, now }: { jobs: CompanyDetail["jobs"]; now: Date }) {
  return (
    <section className="mt-8 wrap-anywhere">
      <h2 className="mb-1">Jobs</h2>
      <Table caption="Jobs" stacks>
        <thead>
          <tr>
            <th scope="col">Job</th>
            <th scope="col">Roles</th>
            <th scope="col">Stage</th>
            <th scope="col" data-number>
              Good matches
            </th>
            <th scope="col" data-number>
              Sent
            </th>
            <th scope="col" data-number>
              Offers
            </th>
            <th scope="col" data-number>
              Added
            </th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.id}>
              <th scope="row">
                <Link href={`/admin/jobs/${job.id}/${job.matches ? "results" : "checklist"}`}>{job.title}</Link>
              </th>
              <td data-label="Roles">{job.roles.join(", ")}</td>
              <td>
                <StageStatus stage={job.stage} />
                {job.error && <DraftProblem job={job} message={job.error.message} canRetry={job.error.canRetry} />}
              </td>
              <td data-number data-label="Good matches">
                {job.matches ? `${job.matches.good} of ${job.matches.eligible}` : <span className="text-soft">Not matched</span>}
              </td>
              <td data-number data-label="Sent">
                {job.sent}
              </td>
              <td data-number data-label="Offers">
                {job.offers}
              </td>
              <td data-number data-label="Added">
                {timeAgo(job.createdAt, now)}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </section>
  );
}

function DraftProblem({ job, message, canRetry }: { job: JobView; message: string; canRetry: boolean }) {
  return (
    <>
      <p className="text-soft text-small">{message}</p>
      <FormActions>
        {canRetry && <RetryDraft jobId={job.id} title={job.title} />}
        <ButtonLink look="text" href={`/admin/jobs/${job.id}/checklist`} aria-label={`Write the criteria yourself: ${job.title}`}>
          Write the criteria yourself
        </ButtonLink>
      </FormActions>
    </>
  );
}
