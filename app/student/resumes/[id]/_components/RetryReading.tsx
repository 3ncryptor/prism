"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";

export function RetryReading({ id }: { id: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isAsking, startTransition] = useTransition();
  const retry = () =>
    startTransition(async () => {
      const result = await callApi("POST", `/api/resumes/${id}/retry`);
      setError(result.ok ? null : result.error.message);
      router.refresh();
    });
  return (
    <div className="mt-4">
      {error && <Message tone="bad">{error}</Message>}
      <Button look="main" onClick={retry} disabled={isAsking}>
        Try again
      </Button>
    </div>
  );
}
