"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { problemWith, type Content } from "@/app/admin/jobs/[id]/checklist/_components/checklistEdits";
import { callApi } from "@/lib/http/postJson";
import type { ErrorCode } from "@/lib/http/result";
import type { ChecklistView, getJob } from "@/lib/services/jobService";

const SAVE_AFTER_MS = 800;

type Base = Omit<ChecklistView, "items" | "rules">;

const contentOf = ({ items, rules }: ChecklistView): Content => ({ items, rules });

/** Keeps what the officer is editing, and saves it a moment after the last change, one save at a time. */
export function useChecklistDraft(jobId: string, first: ChecklistView) {
  const router = useRouter();
  /** The version, revision and status the server has. */
  const [base, setBase] = useState<Base>(first);
  const [content, setContent] = useState(() => contentOf(first));
  const [saved, setSaved] = useState(content);
  const [isBusy, setIsBusy] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What another officer saved in the meantime. Nothing is saved until this officer chooses. */
  const [theirs, setTheirs] = useState<ChecklistView | null>(null);

  const isChanged = content !== saved;
  const canSave = isChanged && !isBusy && !error && !theirs && !problemWith(content);

  const replace = useCallback((checklist: ChecklistView) => {
    const next = contentOf(checklist);
    setBase(checklist);
    setContent(next);
    setSaved(next);
    setTheirs(null);
    setError(null);
  }, []);

  const handleRefusal = useCallback(
    async ({ code, message, fields }: { code: ErrorCode; message: string; fields?: Record<string, string> }) => {
      if (code !== "CONFLICT") return setError(Object.values(fields ?? {})[0] ?? message);
      const latest = await callApi<Awaited<ReturnType<typeof getJob>>>("GET", `/api/admin/jobs/${jobId}`);
      if (latest.ok) setTheirs(latest.data.checklist);
      else setError(message);
    },
    [jobId],
  );

  const send = useCallback(
    (sent: Content, { version, revision }: Base) =>
      callApi<{ checklist: ChecklistView }>("PUT", `/api/admin/jobs/${jobId}/checklist`, { version, revision, ...sent }),
    [jobId],
  );

  const sending = useRef<ReturnType<typeof send> | null>(null);
  const save = useCallback(async () => {
    setIsBusy(true);
    sending.current = send(content, base);
    const result = await sending.current;
    sending.current = null;
    if (result.ok) {
      setBase(result.data.checklist);
      setSaved(content);
      // Otherwise the back button would bring back the page as it was before this change.
      router.refresh();
    } else {
      await handleRefusal(result.error);
    }
    setIsBusy(false);
  }, [base, content, handleRefusal, router, send]);

  useEffect(() => {
    if (!canSave) return;
    const timer = setTimeout(save, SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [canSave, save]);

  // Leaving within that moment still saves: a link inside the app here, a closed tab with a question below.
  const leave = useRef<() => Promise<unknown>>(null);
  useEffect(() => {
    leave.current = async () => {
      if (!isChanged || error || theirs || problemWith(content)) return;
      const last = await sending.current;
      if (!last || last.ok) await send(content, last?.data.checklist ?? base);
    };
  }, [base, content, error, isChanged, send, theirs]);
  useEffect(() => () => void leave.current?.(), []);
  useEffect(() => {
    if (!isChanged) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isChanged]);

  async function approve() {
    setIsApproving(true);
    setError(null);
    const { version, revision } = base;
    const result = await callApi<{ checklist: ChecklistView }>("POST", `/api/admin/jobs/${jobId}/checklist/approve`, { version, revision });
    if (result.ok) {
      replace(result.data.checklist);
      router.refresh();
    } else {
      await handleRefusal(result.error);
    }
    setIsApproving(false);
    return result.ok;
  }

  return {
    base,
    content,
    error,
    theirs,
    isBusy,
    isApproving,
    isChanged,
    approve,
    /** Also lets a failed save be tried again. */
    change: (next: Partial<Content>) => {
      setError(null);
      setContent((now) => ({ ...now, ...next }));
    },
    retry: () => setError(null),
    loadTheirs: () => theirs && replace(theirs),
    /** The next save starts from their version and puts this one in its place. */
    keepMine: () => {
      if (!theirs) return;
      setBase(theirs);
      setSaved(contentOf(theirs));
      setTheirs(null);
    },
  };
}
