"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";
import type { RunView } from "@/lib/services/runService";
import styles from "./PublishPanel.module.css";

interface PublishPanelProps {
  run: Pick<RunView, "id" | "isPublished">;
  isEarlierPublished: boolean;
}

/** Lets students see their own result, after saying exactly what that is. */
export function PublishPanel({ run, isEarlierPublished }: PublishPanelProps) {
  const router = useRouter();
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startTransition] = useTransition();

  const save = (isPublished: boolean) =>
    startTransition(async () => {
      const result = await callApi("POST", `/api/admin/runs/${run.id}/publish`, { isPublished });
      setError(result.ok ? null : result.error.message);
      if (result.ok) setIsOpen(false);
      router.refresh();
    });

  return (
    <section className={styles.panel} aria-label="What students see">
      <div className={styles.top}>
        <p role="status">
          {run.isPublished
            ? "Students can see their own result."
            : isEarlierPublished
              ? "Students still see the results of an earlier run."
              : "Students can't see these results."}
        </p>
        {run.isPublished ? (
          <Button onClick={() => save(false)} disabled={isSaving}>
            {isSaving ? "Hiding…" : "Hide from students"}
          </Button>
        ) : (
          <Button onClick={() => setIsOpen(!isOpen)} aria-expanded={isOpen} aria-controls={id}>
            Publish to students
          </Button>
        )}
      </div>
      <div id={id} hidden={!isOpen || run.isPublished}>
        <p>Each student will see, about their own resume only:</p>
        <ul className={styles.list}>
          <li>their group, in plain words</li>
          <li>what their resume shows for each requirement, with the line that shows it</li>
          <li>what is not clear</li>
          <li>the eligibility rule, if one stopped them</li>
        </ul>
        <p>They never see a score, a position, the shortlist or another student.</p>
        <FormActions>
          <Button onClick={() => save(true)} disabled={isSaving}>
            {isSaving ? "Publishing…" : "Publish now"}
          </Button>
          <Button look="text" onClick={() => setIsOpen(false)}>
            Cancel
          </Button>
        </FormActions>
      </div>
      {error && <Message tone="bad">{error}</Message>}
    </section>
  );
}
