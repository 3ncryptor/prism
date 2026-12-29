import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  /** Why it is empty, and what to do about it. */
  children: ReactNode;
  action?: ReactNode;
  /** For a page that is nothing else, so its title is the main heading. */
  isPage?: boolean;
}

/** Also used for errors: both are a page with nothing on it and one thing to do. */
export function EmptyState({ title, children, action, isPage = false }: EmptyStateProps) {
  return (
    <div className="max-w-[60ch] py-10">
      {isPage ? <h1>{title}</h1> : <h2>{title}</h2>}
      <p className="mt-1 mb-4 text-soft">{children}</p>
      {action}
    </div>
  );
}
