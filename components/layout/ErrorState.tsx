"use client";

import { EmptyState } from "@/components/layout/EmptyState";
import { Button } from "@/components/ui/Button";

interface ErrorStateProps {
  error: Error;
  reset: () => void;
}

/** What a page shows when it can't load. Each area's error.tsx is this. */
export function ErrorState({ reset }: ErrorStateProps) {
  return (
    <div role="alert">
      <EmptyState title="This page didn't load" action={<Button onClick={reset}>Try again</Button>}>
        Something went wrong on our side. Try again in a moment.
      </EmptyState>
    </div>
  );
}
