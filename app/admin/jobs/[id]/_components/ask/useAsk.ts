"use client";

import { useEffect, useRef, useState } from "react";
import { callApi } from "@/lib/http/postJson";
import { readLines } from "@/lib/http/readLines";
import type { Result } from "@/lib/http/result";
import type { ToolName } from "@/lib/schemas/assistant";
import type { AssistantEvent, ThreadView } from "@/lib/services/assistantService";

const BROKE_OFF = "The answer broke off. Check your connection and ask again.";

/** A question that has no answer yet. */
export interface Asking {
  question: string;
  steps: ToolName[];
  error: string | null;
}

export function useAsk(jobId: string) {
  const [view, setView] = useState<ThreadView | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);

  // Leaving the job ends the work, so no one waits for an answer that nobody reads.
  useEffect(() => () => running.current?.abort(), []);

  async function load() {
    const result = await callApi<ThreadView>("GET", `/api/admin/jobs/${jobId}/assistant`);
    if (result.ok) setView(result.data);
    setLoadError(result.ok ? null : result.error.message);
  }

  async function ask(question: string) {
    const stop = new AbortController();
    running.current = stop;
    setAsking({ question, steps: [], error: null });
    const fail = (error: string) => setAsking((now) => now && { ...now, error });
    try {
      const response = await fetch(`/api/admin/jobs/${jobId}/assistant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, threadId: view?.thread?.id }),
        signal: stop.signal,
      });
      if (!response.ok || !response.body) {
        const refused = (await response.json()) as Result<never>;
        return fail(refused.ok ? BROKE_OFF : refused.error.message);
      }
      let isOver = false;
      for await (const line of readLines(response.body)) {
        const event = JSON.parse(line) as AssistantEvent;
        if (event.type === "step") setAsking((now) => now && { ...now, steps: [...now.steps, event.tool] });
        else isOver = true;
        if (event.type === "error") fail(event.message);
        if (event.type === "answer") {
          setView(
            (now) =>
              now && {
                ...now,
                questionsLeft: event.questionsLeft,
                thread: { id: event.threadId, turns: [...(now.thread?.turns ?? []), event.turn] },
              },
          );
          setAsking(null);
        }
      }
      if (!isOver) fail(BROKE_OFF);
    } catch {
      if (stop.signal.aborted) setAsking(null);
      else fail(BROKE_OFF);
    }
  }

  const startNew = () => {
    setView((now) => now && { ...now, thread: null });
    setAsking(null);
  };
  const isBusy = asking !== null && asking.error === null;
  return { view, asking, isBusy, loadError, load, ask, startNew, stop: () => running.current?.abort() };
}
