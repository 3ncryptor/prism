"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";

/** Lets Prism draft the checklist again. The page then shows its progress. */
export function RetryDraft({ jobId, title }: { jobId: string; title: string }) {
  const router = useRouter();
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string>();

  async function handleClick() {
    setIsSending(true);
    const result = await callApi("POST", `/api/admin/jobs/${jobId}/retry`);
    setError(result.ok ? undefined : result.error.message);
    setIsSending(false);
    router.refresh();
  }

  return (
    <>
      <Button onClick={handleClick} disabled={isSending} aria-label={`Try again: ${title}`}>
        Try again
      </Button>
      {error && <Message tone="bad">{error}</Message>}
    </>
  );
}
