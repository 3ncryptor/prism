"use client";

import { useEffect, useState } from "react";
import { callApi } from "@/lib/http/postJson";
import type { JobResults, ResultPage } from "@/lib/services/resultService";
import type { RunView } from "@/lib/services/runService";

export type ShownResults = JobResults & { shown: RunView };

const TYPING_MS = 250;

/** Changes whenever the list may look different. */
function stampOf({ shown, counts }: ShownResults): string {
  return JSON.stringify([shown.id, shown.stage, shown.reading, Object.entries(counts).sort()]);
}

function add(pages: Record<string, ResultPage>, term: string, next: ResultPage): Record<string, ResultPage> {
  const known = pages[term]?.rows ?? [];
  // Places move while a run reads, so the next page may repeat someone.
  const seen = new Set(known.map(({ studentId }) => studentId));
  return { ...pages, [term]: { ...next, rows: [...known, ...next.rows.filter(({ studentId }) => !seen.has(studentId))] } };
}

/**
 * The list as the officer first saw it. New results arrive while a run reads, and they must not move
 * the list under the officer's hands, so it changes only on `refresh`.
 */
export function useResultList(latest: ShownResults) {
  const [kept, setKept] = useState(latest);
  const [pages, setPages] = useState<Record<string, ResultPage>>({ "": latest.page });
  const [search, setSearch] = useState("");
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const term = search.trim().toLowerCase();
  const page = pages[term];
  const { shown, group } = kept;

  const load = async (cursor: string) => {
    const query = new URLSearchParams({ group, search: term, cursor });
    const result = await callApi<ResultPage>("GET", `/api/admin/runs/${shown.id}/results?${query}`);
    setError(result.ok ? null : result.error.message);
    if (result.ok) setPages((now) => add(now, term, result.data));
  };

  useEffect(() => {
    if (page) return;
    const timer = setTimeout(() => void load("0"), TYPING_MS);
    return () => clearTimeout(timer);
    // `load` is made of the values below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, term, group, shown.id]);

  return {
    ...kept,
    /** Places can change while every number stays the same, so a refresh counts too. */
    stamp: `${version} ${stampOf(kept)}`,
    page,
    search,
    setSearch,
    error,
    loadMore: () => (page?.nextCursor ? load(page.nextCursor) : undefined),
    hasChanged: stampOf(kept) !== stampOf(latest),
    refresh: () => {
      setKept(latest);
      setVersion((now) => now + 1);
      setPages({ "": latest.page });
      setSearch("");
      setError(null);
    },
  };
}
