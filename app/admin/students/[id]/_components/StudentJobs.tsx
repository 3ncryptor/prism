import Link from "next/link";
import { shortOf } from "@/app/admin/students/[id]/_components/studentWords";
import { Status } from "@/components/ui/Status";
import { Table } from "@/components/ui/Table";
import { GROUP_NAMES } from "@/lib/results/words";
import type { StudentJob } from "@/lib/services/studentDetailService";

const STAGE_WORDS = { SENT: "Sent", INTERVIEWED: "Interviewed", OFFER: "Offer", ACCEPTED: "Accepted" } as const;

export function StudentJobs({ jobs }: { jobs: StudentJob[] }) {
  return (
    <Table caption="Jobs" stacks>
      <thead>
        <tr>
          <th scope="col">Job</th>
          <th scope="col">Result</th>
          <th scope="col">What was missing</th>
          <th scope="col">Shortlist</th>
        </tr>
      </thead>
      <tbody>
        {jobs.map((job) => (
          <tr key={job.jobId}>
            <th scope="row">
              <Link href={`/admin/jobs/${job.jobId}/results?group=${job.group}`}>{job.title}</Link>{" "}
              <span className="font-normal text-soft">{job.company}</span>
            </th>
            <td data-label="Result">
              {GROUP_NAMES[job.group]}
              {job.score !== null && <span className="text-soft"> {job.score}</span>}
            </td>
            <td data-label="What was missing" className="text-soft">
              {shortOf(job)}
            </td>
            <td data-label="Shortlist">
              <ShortlistState shortlist={job.shortlist} />
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function ShortlistState({ shortlist }: Pick<StudentJob, "shortlist">) {
  if (!shortlist) return <span className="text-soft">Not on it</span>;
  const words = shortlist.stage ? STAGE_WORDS[shortlist.stage] : "On it, not sent";
  if (shortlist.stoppedBy) return <Status tone="quiet">{words}, then stopped</Status>;
  return <Status tone="good">{words}</Status>;
}
