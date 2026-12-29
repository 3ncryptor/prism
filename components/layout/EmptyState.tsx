import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface EmptyStateProps {
  title: string;
  /** Why it is empty, and what to do about it. */
  children: ReactNode;
  action?: ReactNode;
  /** For a page that is nothing else, so its title is the main heading. */
  isPage?: boolean;
  /** For a page whose title only says where you are, so this is the largest text. */
  isAnswer?: boolean;
}

/** Also used for errors: both are a page with nothing on it and one thing to do. */
export function EmptyState({ title, children, action, isPage = false, isAnswer = false }: EmptyStateProps) {
  return (
    <div className="max-w-[60ch] py-8">
      {isPage ? <h1>{title}</h1> : <h2 className={cn(isAnswer && "text-large tracking-tight")}>{title}</h2>}
      <p className="mt-1 mb-4 text-soft">{children}</p>
      {action}
    </div>
  );
}
