import type { ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { AskPrism } from "@/app/admin/jobs/[id]/_components/ask/AskPrism";
import { Crumb } from "@/components/layout/Crumb";
import { cn } from "@/lib/cn";
import type { JobSteps } from "@/lib/services/jobService";

/** In the order the work is done. */
const STEPS = [
  { step: "criteria", path: "checklist", label: "Criteria" },
  { step: "matches", path: "results", label: "Matches" },
  { step: "shortlist", path: "shortlist", label: "Shortlist" },
  { step: "share", path: "share", label: "Share" },
  { step: "outcomes", path: "outcomes", label: "Outcomes" },
] as const;

interface JobHeaderProps {
  job: { id: string; title: string; shortlisted: number; steps: JobSteps };
  company: { id: string; name: string };
  /** Missing on a page beside the steps, such as Why. */
  step?: keyof JobSteps;
  /** One short line at the right of the steps. */
  status?: ReactNode;
  /** The one button that leads to the next step. */
  action?: ReactNode;
}

/** The top of every page of a job. It stays in view, so the next step is never a scroll away. */
export function JobHeader({ job, company, step: current, status, action }: JobHeaderProps) {
  return (
    <>
      {/* Small, because it only says where you are. The step's own answer is the largest text. */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h1 className="min-w-0 text-medium tracking-normal [overflow-wrap:anywhere]">
          <Crumb href={`/admin/companies/${company.id}`} label={company.name}>
            {job.title}
          </Crumb>
        </h1>
        <AskPrism jobId={job.id} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line py-2 frame:sticky frame:top-0 frame:z-10 frame:bg-panel">
        <nav aria-label="Steps of this job" className="-ml-2 flex max-w-full gap-1 max-sm:w-full max-sm:justify-between max-sm:text-small">
          {STEPS.map(({ step, path, label }, index) => {
            const isDone = job.steps[step];
            const isCurrent = step === current;
            return (
              <Link
                key={step}
                href={`/admin/jobs/${job.id}/${path}`}
                aria-current={isCurrent ? "step" : undefined}
                className="flex min-h-(--control) items-center gap-2 rounded-lg px-2 text-soft hover:bg-hover hover:text-ink hover:no-underline aria-[current]:font-semibold aria-[current]:text-ink max-sm:px-1"
              >
                <i
                  aria-hidden="true"
                  className={cn(
                    "grid size-5 flex-none place-items-center rounded-full text-small font-semibold not-italic max-sm:hidden",
                    isCurrent ? "bg-solid text-on-solid" : isDone ? "bg-good-soft text-good" : "bg-press",
                  )}
                >
                  {isDone && !isCurrent ? <Check className="size-3" strokeWidth={3} /> : index + 1}
                </i>
                {label}
                {step === "shortlist" && job.shortlisted > 0 && ` ${job.shortlisted}`}
                {isDone && <span className="sr-only">done</span>}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:ml-0 max-sm:w-full">
          {status && <div className="text-small text-soft">{status}</div>}
          {action}
        </div>
      </div>
    </>
  );
}
