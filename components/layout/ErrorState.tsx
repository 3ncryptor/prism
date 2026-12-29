"use client";

import { EmptyState } from "@/components/layout/EmptyState";
import { Button } from "@/components/ui/Button";

interface ErrorStateProps {
  error: Error;
  retry: () => void;
}

/** What a page shows when it can't load. Each area's error.tsx is this. */
export function ErrorState({ retry }: ErrorStateProps) {
  return (
    <div role="alert">
      <EmptyState isPage title="This page didn't load" action={<Button onClick={retry}>Try again</Button>}>
        Something went wrong on our side. Try again in a moment.
      </EmptyState>
    </div>
  );
}
