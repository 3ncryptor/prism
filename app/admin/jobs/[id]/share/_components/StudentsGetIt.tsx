"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Message, Status } from "@/components/ui/Status";
import { timeAgo } from "@/lib/format/timeAgo";
import { callApi } from "@/lib/http/postJson";
import type { Result } from "@/lib/http/result";
import type { AnnouncementView } from "@/lib/services/announcementService";
import type { RunView } from "@/lib/services/runService";

/** A message can't be taken back, so there is a moment to stop it. */
const STOP_SECONDS = 6;

interface StudentsGetItProps {
  company: string;
  /** Null while there is no finished run. */
  run: Pick<RunView, "id" | "isPublished"> | null;
  /** What students were told of this run. Null when it was never published. */
  told: AnnouncementView | null;
  /** Students on the shortlist now. */
  listed: number;
  isEarlierPublished: boolean;
  isMain: boolean;
}

/** Tells every student that the results are out, and says exactly what each of them sees. */
export function StudentsGetIt({ company, run, told, listed, isEarlierPublished, isMain }: StudentsGetItProps) {
  const router = useRouter();
  const [showNames, setShowNames] = useState(told?.showNames ?? true);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startTransition] = useTransition();

  const save = (call: () => Promise<Result<unknown>>) =>
    startTransition(async () => {
      const result = await call();
      setError(result.ok ? null : result.error.message);
      router.refresh();
    });
  const publish = (id: string, isPublished: boolean) => save(() => callApi("POST", `/api/admin/runs/${id}/publish`, { isPublished, showNames }));
  const change = (id: string, input: object) => save(() => callApi("PATCH", `/api/admin/runs/${id}/announcement`, input));

  useEffect(() => {
    if (secondsLeft === null || !run) return;
    const timer = setTimeout(() => {
      if (secondsLeft > 1) return setSecondsLeft(secondsLeft - 1);
      setSecondsLeft(null);
      publish(run.id, true);
    }, 1000);
    return () => clearTimeout(timer);
    // `publish` is made again on each render and uses only what is listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, run?.id]);

  const handleNames = (isOn: boolean) => {
    setShowNames(isOn);
    if (run?.isPublished) change(run.id, { showNames: isOn });
  };
  const isWaiting = secondsLeft !== null;

  return (
    <section aria-labelledby="to-students">
      <h2 id="to-students">Your students get their result</h2>
      <p className="mt-2" role="status">
        {run?.isPublished ? (
          <Status tone="good">Students can see their own result{told && `, told ${timeAgo(told.publishedAt)}`}.</Status>
        ) : isEarlierPublished ? (
          "Students still see the results of an earlier run."
        ) : (
          <span className="text-soft">Students can&apos;t see these results.</span>
        )}
      </p>
      <p className="mt-4">Every student gets the same words, because others may see their screen:</p>
      <p className="mt-2 rounded-xl bg-sunk px-4 py-4">
        <span className="block font-medium">{company}&apos;s results are out</span>
        <span className="block text-small text-soft">Open Prism to see yours</span>
      </p>
      <p className="mt-4">Inside, each student sees:</p>
      <ul className="mt-2 grid list-disc gap-1 pl-4 marker:text-data-3">
        <li>if they are on the shortlist{listed === 0 && ". It is empty now, so students are told nothing about it"}</li>
        <li>what their own resume shows for each requirement, and what is not clear</li>
        <li>the eligibility rule, if one stopped them</li>
      </ul>
      <Checkbox
        label="Show who was shortlisted"
        hint="Name and branch only. They never see a score, a position or anything else about another student."
        checked={showNames}
        disabled={isWaiting || isSaving}
        onChange={(event) => handleNames(event.target.checked)}
      />
      {run?.isPublished && told && (told.added > 0 || told.removed > 0) && (
        <div className="mt-6 rounded-xl bg-warning-soft px-4 py-4">
          <p>The shortlist changed since students were told{describeChange(told)}. They still see the earlier one.</p>
          <Button className="mt-2" onClick={() => change(run.id, { updateList: true })} disabled={isSaving}>
            Show the new list
          </Button>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {!run ? (
          <p>Match the students first. Then you can publish.</p>
        ) : isWaiting ? (
          <>
            <Button look="main" onClick={() => setSecondsLeft(null)}>
              Stop
            </Button>
            <p role="status">
              Telling all students <span aria-hidden="true">in {secondsLeft}</span>
              <span className="visually-hidden">in a few seconds</span>
            </p>
          </>
        ) : run.isPublished ? (
          <Button onClick={() => publish(run.id, false)} disabled={isSaving}>
            {isSaving ? "Saving…" : "Hide from students"}
          </Button>
        ) : (
          <Button look={isMain ? "main" : "plain"} onClick={() => setSecondsLeft(STOP_SECONDS)} disabled={isSaving}>
            {isSaving ? "Publishing…" : "Publish to students"}
          </Button>
        )}
      </div>
      {error && <Message tone="bad">{error}</Message>}
    </section>
  );
}

function describeChange({ added, removed }: AnnouncementView): string {
  const parts = [added > 0 && `${added} added`, removed > 0 && `${removed} removed`].filter(Boolean);
  return `: ${parts.join(" and ")}`;
}
