"use client";

import { useEffect, useState } from "react";
import { callApi } from "@/lib/http/postJson";
import type { Rule } from "@/lib/schemas/checklist";
import type { ChecklistPreview } from "@/lib/services/checklistService";

const ASK_AFTER_MS = 250;

/** Counts who the rules let in, a moment after the last change. The old numbers stay until the new ones come. */
export function usePreview(jobId: string, rules: Rule[]) {
  const key = JSON.stringify(rules);
  const [known, setKnown] = useState<Record<string, ChecklistPreview>>({});
  const [shown, setShown] = useState<ChecklistPreview | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const error = failed?.key === key ? failed.message : null;
  const isKnown = key in known;

  useEffect(() => {
    if (isKnown || error) return;
    let isCurrent = true;
    const timer = setTimeout(async () => {
      const result = await callApi<{ preview: ChecklistPreview }>("POST", `/api/admin/jobs/${jobId}/checklist/preview`, {
        rules: JSON.parse(key),
      });
      if (result.ok) setKnown((others) => ({ ...others, [key]: result.data.preview }));
      if (!isCurrent) return;
      if (result.ok) setShown(result.data.preview);
      else setFailed({ key, message: result.error.message });
    }, ASK_AFTER_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [error, isKnown, jobId, key]);

  return { preview: known[key] ?? shown, isOld: !isKnown, error, retry: () => setFailed(null) };
}
