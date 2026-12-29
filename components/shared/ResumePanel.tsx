"use client";

import { resumeFileUrl } from "@/components/shared/ProofQuote";
import { ResumePage } from "@/components/shared/ResumePage";
import { useResumePdf } from "@/components/shared/useResumePdf";
import { Skeleton } from "@/components/ui/Skeleton";

export interface ResumeLine {
  quote: string;
  /** Null when the line was not found in the PDF. */
  page: number | null;
  /** Goes up each time someone asks to see it, so that the same line comes into view again. */
  asked: number;
}

interface ResumePanelProps {
  resumeId: string;
  /** Whose resume it is. */
  name: string;
  line: ResumeLine | null;
}

/** The resume as the student uploaded it, with the open line marked. */
export function ResumePanel({ resumeId, name, line }: ResumePanelProps) {
  const pdf = useResumePdf(resumeId);
  return (
    <section aria-label={`Resume of ${name}`} className="grid gap-3">
      <p className="flex flex-wrap justify-between gap-x-4 text-small text-soft">
        <span role="status">
          {pdf.state === "READY" && line && line.page === null ? "This line was not found in the PDF" : pdf.state === "LOADING" ? "Opening the resume" : "Resume"}
        </span>
        <a href={resumeFileUrl(resumeId, line?.page)} target="_blank" rel="noreferrer">
          Open the PDF<span className="visually-hidden"> in a new tab</span>
        </a>
      </p>
      {pdf.state === "LOADING" && <Skeleton className="aspect-[1/1.414] w-full rounded-md" />}
      {pdf.state === "FAILED" && <p>The resume could not be shown here. Open the PDF instead.</p>}
      {pdf.state === "READY" &&
        pdf.pages.map((page, index) => (
          <ResumePage
            key={`${resumeId} ${index}`}
            page={page}
            label={`Page ${index + 1} of ${pdf.pages.length}`}
            quote={line?.page === index + 1 ? line.quote : null}
            asked={line?.asked ?? 0}
          />
        ))}
    </section>
  );
}
