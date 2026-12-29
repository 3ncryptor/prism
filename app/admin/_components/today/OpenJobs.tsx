import Link from "next/link";
import { Status } from "@/components/ui/Status";
import { Table } from "@/components/ui/Table";
import { timeAgo } from "@/lib/format/timeAgo";
import type { JobStage, OpenJob } from "@/lib/today/jobs";

type Tone = "good" | "warning" | "bad" | "quiet";
const STAGES: Record<JobStage, { words: string; tone: Tone; step: "checklist" | "results" | "shortlist" }> = {
  DRAFTING: { words: "Reading the JD", tone: "quiet", step: "checklist" },
  DRAFT_FAILED: { words: "Not drafted", tone: "bad", step: "checklist" },
  CHECKLIST: { words: "Criteria to approve", tone: "warning", step: "checklist" },
  READY_TO_MATCH: { words: "Ready to match", tone: "warning", step: "checklist" },
  MATCHING: { words: "Matching", tone: "quiet", step: "results" },
  RUN_FAILED: { words: "Run failed", tone: "bad", step: "results" },
  REVIEWING: { words: "Reviewing", tone: "quiet", step: "results" },
  SENT: { words: "Sent", tone: "good", step: "shortlist" },
};

export function OpenJobs({ jobs, now }: { jobs: OpenJob[]; now: Date }) {
  return (
    <Table caption="Open jobs" stacks>
      <thead>
        <tr>
          <th scope="col">Job</th>
          <th scope="col">Stage</th>
          <th scope="col" data-number>
            Good matches
          </th>
          <th scope="col" data-number>
            In this stage since
          </th>
        </tr>
      </thead>
      <tbody>
        {jobs.map(({ jobId, company, title, stage, matches, waitingSince }) => (
          <tr key={jobId}>
            <th scope="row">
              <Link href={`/admin/jobs/${jobId}/${STAGES[stage].step}`}>{title}</Link> <span className="font-normal text-soft">{company}</span>
            </th>
            <td data-label="Stage">
              <Status tone={STAGES[stage].tone}>{STAGES[stage].words}</Status>
            </td>
            <td data-number data-label="Good matches">
              {matches ? `${matches.good} of ${matches.eligible}` : "Not matched"}
            </td>
            <td data-number data-label="In this stage since">
              {timeAgo(waitingSince, now)}
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
