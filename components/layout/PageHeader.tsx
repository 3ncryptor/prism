import type { ReactNode } from "react";

interface PageHeaderProps {
  title: ReactNode;
  /** One line under the title that answers the page's question. */
  summary?: ReactNode;
  /** Buttons at the right. At most one of them is filled. */
  actions?: ReactNode;
}

export function PageHeader({ title, summary, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap justify-between gap-x-6 gap-y-4">
      <div>
        <h1>{title}</h1>
        {summary && <p className="mt-1 text-soft">{summary}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
