"use client";

import { useEffect, useState } from "react";
import { callApi } from "@/lib/http/postJson";
import type { Tuning } from "@/lib/schemas/tuning";
import type { TunePreview } from "@/lib/services/tuneService";

const MOVING_MS = 120;

/** What the numbers under the officer's hand would do. The last answer stays on screen until the next one is here. */
export function useTuning(runId: string, isOn: boolean) {
  const [wanted, setWanted] = useState<Tuning | null>(null);
  const [saved, setSaved] = useState<Tuning | null>(null);
  const [preview, setPreview] = useState<TunePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!isOn) return;
    let isOld = false;
    const ask = async () => {
      const result = await callApi<{ preview: TunePreview }>("POST", `/api/admin/runs/${runId}/tune/preview`, { tuning: wanted ?? undefined });
      if (isOld) return;
      setError(result.ok ? null : result.error.message);
      if (!result.ok) return;
      setPreview(result.data.preview);
      if (!wanted) setSaved(result.data.preview.tuning);
    };
    const timer = setTimeout(() => void ask(), wanted ? MOVING_MS : 0);
    return () => {
      isOld = true;
      clearTimeout(timer);
    };
  }, [runId, isOn, wanted, tries]);

  return {
    /** The numbers to show in the sliders. Null until the run's own numbers are known. */
    tuning: wanted ?? saved,
    saved,
    preview,
    error,
    change: setWanted,
    retry: () => setTries((now) => now + 1),
    /** Ranks the run again. Returns whether it worked. */
    use: async (tuning: Tuning): Promise<boolean> => {
      const result = await callApi("PUT", `/api/admin/runs/${runId}/tune`, { tuning });
      setError(result.ok ? null : result.error.message);
      if (result.ok) {
        setSaved(tuning);
        setTries((now) => now + 1);
      }
      return result.ok;
    },
  };
}
