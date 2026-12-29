"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";

/** Only for what was recorded by hand. */
export function UndoPlacement({ studentId }: { studentId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [isSaving, startTransition] = useTransition();

  const undo = () =>
    startTransition(async () => {
      const result = await callApi("DELETE", `/api/admin/students/${studentId}/placement`);
      setError(result.ok ? undefined : result.error.message);
      router.refresh();
    });

  return (
    <>
      <Button onClick={undo} disabled={isSaving}>
        {isSaving ? "Undoing…" : "Undo placement"}
      </Button>
      {error && <Message tone="bad">{error}</Message>}
    </>
  );
}
