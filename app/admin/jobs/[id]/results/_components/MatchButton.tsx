"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";

interface MatchButtonProps {
  jobId: string;
  look?: "main" | "plain" | "text";
  children: string;
}

/** Starts a run over every available student. */
export function MatchButton({ jobId, look = "plain", children }: MatchButtonProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isStarting, startTransition] = useTransition();

  const start = () =>
    startTransition(async () => {
      const result = await callApi("POST", `/api/admin/jobs/${jobId}/runs`);
      setError(result.ok ? null : result.error.message);
      router.refresh();
    });

  return (
    <>
      <Button look={look} onClick={start} disabled={isStarting}>
        {isStarting ? "Starting…" : children}
      </Button>
      {error && <Message tone="bad">{error}</Message>}
    </>
  );
}
