"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Message, Status } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";
import type { RunView } from "@/lib/services/runService";

interface StudentsGetItProps {
  /** Null while there is no finished run. */
  run: Pick<RunView, "id" | "isPublished"> | null;
  isEarlierPublished: boolean;
  isMain: boolean;
}

/** Lets students see their own result, and says exactly what that is. */
export function StudentsGetIt({ run, isEarlierPublished, isMain }: StudentsGetItProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startTransition] = useTransition();

  const save = (id: string, isPublished: boolean) =>
    startTransition(async () => {
      const result = await callApi("POST", `/api/admin/runs/${id}/publish`, { isPublished });
      setError(result.ok ? null : result.error.message);
      router.refresh();
    });

  return (
    <section aria-labelledby="to-students">
      <h2 id="to-students">Your students get their result</h2>
      <p className="mt-1.5" role="status">
        {run?.isPublished ? (
          <Status tone="good">Students can see their own result.</Status>
        ) : isEarlierPublished ? (
          "Students still see the results of an earlier run."
        ) : (
          <span className="text-soft">Students can&apos;t see these results.</span>
        )}
      </p>
      <p className="mt-3.5">Each student sees, about their own resume only:</p>
      <ul className="mt-1.5 grid list-disc gap-0.5 pl-4.5 marker:text-data-3">
        <li>their group, in plain words</li>
        <li>what their resume shows for each requirement, with the line that shows it</li>
        <li>what is not clear</li>
        <li>the eligibility rule, if one stopped them</li>
      </ul>
      <p className="mt-3 text-soft">They never see a score, a position, the shortlist or another student.</p>
      <div className="mt-4.5">
        {!run ? (
          <p>Match the students first. Then you can publish.</p>
        ) : run.isPublished ? (
          <Button onClick={() => save(run.id, false)} disabled={isSaving}>
            {isSaving ? "Hiding…" : "Hide from students"}
          </Button>
        ) : (
          <Button look={isMain ? "main" : "plain"} onClick={() => save(run.id, true)} disabled={isSaving}>
            {isSaving ? "Publishing…" : "Publish to students"}
          </Button>
        )}
      </div>
      {error && <Message tone="bad">{error}</Message>}
    </section>
  );
}
