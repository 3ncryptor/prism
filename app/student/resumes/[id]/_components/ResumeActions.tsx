"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Message } from "@/components/ui/Status";
import type { ResumeRole } from "@/lib/config/resumeRoles";
import { callApi } from "@/lib/http/postJson";
import type { Result } from "@/lib/http/result";

interface ResumeActionsProps {
  id: string;
  role: ResumeRole;
  isPublished: boolean;
  /** False until the first reading is ready. */
  canUse: boolean;
  canRetry: boolean;
}

export function ResumeActions({ id, role, isPublished, canUse, canRetry }: ResumeActionsProps) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(call: () => Promise<Result<unknown>>, onDone: () => void) {
    setIsBusy(true);
    setError(null);
    const result = await call();
    if (result.ok) onDone();
    else setError(result.error.message);
    setIsBusy(false);
  }

  const path = `/api/resumes/${id}`;
  const setInUse = () => run(() => callApi("POST", `${path}/publish`, { isPublished: !isPublished }), router.refresh);
  const retry = () => run(() => callApi("POST", `${path}/retry`), router.refresh);
  const remove = () =>
    run(
      () => callApi("DELETE", path),
      () => router.replace("/student"),
    );

  if (isAsking) {
    return (
      <section>
        <h2>Delete this resume?</h2>
        <p>The file and everything Prism read from it are removed. This can&apos;t be undone.</p>
        {error && <Message tone="bad">{error}</Message>}
        <FormActions>
          <Button onClick={remove} disabled={isBusy}>
            {isBusy ? "Deleting…" : "Yes, delete it"}
          </Button>
          <Button look="text" autoFocus onClick={() => setIsAsking(false)}>
            Keep it
          </Button>
        </FormActions>
      </section>
    );
  }

  return (
    <section>
      {error && <Message tone="bad">{error}</Message>}
      <FormActions>
        {canRetry && (
          <Button look="main" onClick={retry} disabled={isBusy}>
            Try again
          </Button>
        )}
        <ButtonLink look={canRetry ? "plain" : "main"} href={`/student?upload=${role}`}>
          Replace
        </ButtonLink>
        {canUse && (
          <Button onClick={setInUse} disabled={isBusy}>
            {isPublished ? "Stop using" : "Use this resume"}
          </Button>
        )}
        <Button look="text" onClick={() => setIsAsking(true)}>
          Delete
        </Button>
      </FormActions>
    </section>
  );
}
