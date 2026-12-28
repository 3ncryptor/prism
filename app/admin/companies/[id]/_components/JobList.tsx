import Link from "next/link";
import { StageStatus } from "@/app/admin/_components/StageStatus";
import { RetryDraft } from "@/app/admin/_components/RetryDraft";
import { ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Table } from "@/components/ui/Table";
import { timeAgo } from "@/lib/format/timeAgo";
import type { JobView } from "@/lib/services/jobService";
import styles from "./JobList.module.css";

export function JobList({ jobs, now }: { jobs: JobView[]; now: Date }) {
  return (
    <div className={styles.list}>
      <Table caption="Jobs" stacks>
        <thead>
          <tr>
            <th scope="col">Job</th>
            <th scope="col">Roles</th>
            <th scope="col">Stage</th>
            <th scope="col" data-number>
              Added
            </th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.id}>
              <th scope="row">
                <Link href={`/admin/jobs/${job.id}/checklist`}>{job.title}</Link>
              </th>
              <td data-label="Roles">{job.roles.join(", ")}</td>
              <td>
                <StageStatus stage={job.stage} />
                {job.error && <DraftProblem job={job} message={job.error.message} canRetry={job.error.canRetry} />}
              </td>
              <td data-number data-label="Added">
                {timeAgo(job.createdAt, now)}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

function DraftProblem({ job, message, canRetry }: { job: JobView; message: string; canRetry: boolean }) {
  return (
    <>
      <p className="muted small">{message}</p>
      <FormActions>
        {canRetry && <RetryDraft jobId={job.id} title={job.title} />}
        <ButtonLink look="text" href={`/admin/jobs/${job.id}/checklist`} aria-label={`Write the checklist yourself: ${job.title}`}>
          Write the checklist yourself
        </ButtonLink>
      </FormActions>
    </>
  );
}
