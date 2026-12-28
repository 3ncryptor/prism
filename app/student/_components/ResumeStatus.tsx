import { Status } from "@/components/ui/Status";
import type { ResumeView } from "@/lib/services/resumeService";

const PROGRESS = { UPLOADED: "Waiting", READING: "Reading", SPLITTING: "Reading", INDEXING: "Almost done" } as const;

export function ResumeStatus({ resume }: { resume: Pick<ResumeView, "status" | "isPublished"> }) {
  if (resume.status === "FAILED") return <Status tone="bad">Not read</Status>;
  if (resume.status !== "READY") {
    return (
      <Status tone="quiet" icon="clock">
        {PROGRESS[resume.status]}
      </Status>
    );
  }
  return resume.isPublished ? <Status tone="good">In use</Status> : <Status tone="quiet">Not in use</Status>;
}
