import type { ReactNode } from "react";

interface HeadlineProps {
  /** The answer this page gives, as a sentence. */
  children: ReactNode;
  /** One line under it. */
  summary?: ReactNode;
}

/** The largest text on a page whose title only says where you are, such as a step of a job. */
export function Headline({ children, summary }: HeadlineProps) {
  return (
    <div className="max-w-184 [overflow-wrap:anywhere]">
      <h2 className="text-large tracking-tight">{children}</h2>
      {summary && <p className="mt-1 text-soft">{summary}</p>}
    </div>
  );
}
