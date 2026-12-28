"use client";

import { useEffect, useState } from "react";
import { callApi } from "@/lib/http/postJson";
import type { ResultDetail } from "@/lib/services/resultService";

export type LoadedDetail = { result: ResultDetail } | { error: string };

/** Long enough that holding J down doesn't load everyone on the way. */
const MOVING_MS = 150;

/** The full results of these students, kept until `stamp` changes. */
export function useResultDetails(runId: string, studentIds: string[], stamp: string) {
  const [loaded, setLoaded] = useState<Record<string, LoadedDetail>>({});
  const keyOf = (studentId: string) => `${studentId} ${stamp}`;
  const missing = studentIds.filter((id) => !loaded[keyOf(id)]).join(" ");

  useEffect(() => {
    if (!missing) return;
    const timer = setTimeout(() => {
      for (const id of missing.split(" ")) {
        void callApi<{ result: ResultDetail }>("GET", `/api/admin/runs/${runId}/results/${id}`).then((answer) => {
          const detail = answer.ok ? { result: answer.data.result } : { error: answer.error.message };
          setLoaded((now) => ({ ...now, [`${id} ${stamp}`]: detail }));
        });
      }
    }, MOVING_MS);
    return () => clearTimeout(timer);
  }, [missing, runId, stamp]);

  return {
    detailOf: (studentId: string): LoadedDetail | undefined => loaded[keyOf(studentId)],
    retry: (studentId: string) =>
      setLoaded((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== keyOf(studentId)))),
  };
}
