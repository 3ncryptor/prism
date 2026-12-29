"use client";

import { useState } from "react";
import { factWords, VERDICT_WORDS } from "@/app/admin/insights/_components/factWords";
import type { PeopleOf } from "@/app/admin/insights/_components/PeoplePanel";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { Message } from "@/components/ui/Status";
import { postJson } from "@/lib/http/postJson";
import { SMALLEST_SHARE, type Share } from "@/lib/insights/share";
import type { InsightFilter } from "@/lib/schemas/insights";
import type { Explanation } from "@/lib/services/exploreService";

const MOST_SHOWN = 6;
const sayShare = ({ count, total, share }: Share) => (share === null ? `${count} of ${total}` : `${Math.round(share * 100)}%`);

/** "Explain": what sets these students apart from everyone else. It says "likely", because a pattern is no proof of a cause. */
export function Comparison({ of, filter }: { of: PeopleOf; filter: InsightFilter }) {
  const [state, setState] = useState<"IDLE" | "LOADING" | { error: string } | Explanation>("IDLE");
  const ids = of.entryIds ?? of.studentIds;
  if (ids.length < SMALLEST_SHARE) return null;

  async function compare() {
    setState("LOADING");
    const body = { ...filter, unit: of.entryIds ? "SENT" : "STUDENTS", ids, leaveOut: of.leaveOut ?? [] };
    const result = await postJson<Explanation>("/api/admin/insights/explain", body);
    setState(result.ok ? result.data : { error: result.error.message });
  }

  if (state === "IDLE") {
    return (
      <Button onClick={compare} className="mb-6 w-full">
        What sets them apart?
      </Button>
    );
  }
  if (state === "LOADING") return <Skeleton className="mb-6 h-32" />;
  if ("error" in state) {
    return (
      <div className="mb-6">
        <Message tone="bad">{state.error}</Message>
      </div>
    );
  }
  const found = state.differences.filter(({ verdict }) => verdict !== "NO").slice(0, MOST_SHOWN);
  return (
    <section className="mb-8" aria-live="polite">
      <h3>What sets them apart</h3>
      {found.length === 0 ? (
        <p className="mt-1 text-soft">Nothing we hold differs enough to rule out luck. Compared with the other {state.others.count}.</p>
      ) : (
        <>
          <ul className="mt-2">
            {found.map(({ fact, value, label, inGroup, inOthers, verdict }) => (
              <li key={`${fact} ${value}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-line py-2">
                <span>{factWords(fact, value, label)}</span>
                <span className={verdict === "LIKELY" ? "font-medium" : "text-soft"}>{VERDICT_WORDS[verdict]}</span>
                <span className="text-small text-soft tabular-nums">
                  {sayShare(inGroup)} of them, {sayShare(inOthers)} of the others
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-small text-soft">A pattern in the records, not a proven cause.</p>
        </>
      )}
    </section>
  );
}
