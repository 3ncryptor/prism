"use client";

import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "@/lib/http/postJson";

/** Who is on the shortlist. A change shows at once and is taken back when it can't be saved. */
export function useShortlist(jobId: string, saved: string[]) {
  const router = useRouter();
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const isListed = (studentId: string) => changes[studentId] ?? saved.includes(studentId);

  const setListed = async (studentId: string, isOn: boolean, reason?: string): Promise<boolean> => {
    setChanges((now) => ({ ...now, [studentId]: isOn }));
    const path = `/api/admin/jobs/${jobId}/shortlist/${studentId}`;
    const result = isOn ? await callApi("PUT", path, { reason }) : await callApi("DELETE", path);
    setError(result.ok ? null : result.error.message);
    if (!result.ok) setChanges((now) => ({ ...now, [studentId]: !isOn }));
    // The number in the tab comes from the server.
    startTransition(() => router.refresh());
    return result.ok;
  };

  return { isListed, setListed, error };
}
export type Shortlist = ReturnType<typeof useShortlist>;
