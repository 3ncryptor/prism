"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";

/** `error` is why the last try gave no review. */
export function AskForReview({ id, error }: { id: string; error: string | null }) {
  const router = useRouter();
  const [refused, setRefused] = useState<string | null>(null);
  const [isAsking, startTransition] = useTransition();
  const ask = () =>
    startTransition(async () => {
      const result = await callApi("POST", `/api/resumes/${id}/review`);
      setRefused(result.ok ? null : result.error.message);
      router.refresh();
    });
  const problem = refused ?? error;
  return (
    <div className="mt-4">
      {problem && <Message tone="bad">{problem}</Message>}
      <Button look="main" onClick={ask} disabled={isAsking}>
        {isAsking ? "Asking…" : error ? "Try again" : "Review my resume"}
      </Button>
    </div>
  );
}
