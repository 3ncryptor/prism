"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CompareView } from "@/app/admin/jobs/[id]/results/_components/CompareView";
import { GroupFilter } from "@/app/admin/jobs/[id]/results/_components/GroupFilter";
import { GroupList } from "@/app/admin/jobs/[id]/results/_components/GroupList";
import { KeyHelp } from "@/app/admin/jobs/[id]/results/_components/KeyHelp";
import { PublishPanel } from "@/app/admin/jobs/[id]/results/_components/PublishPanel";
import { NarrowList } from "@/app/admin/jobs/[id]/results/_components/ResultsTable";
import { resultsUrl } from "@/app/admin/jobs/[id]/results/_components/resultsUrl";
import { WARNING_WORDS } from "@/app/admin/jobs/[id]/results/_components/runWords";
import { ShortlistControl } from "@/app/admin/jobs/[id]/results/_components/ShortlistControl";
import { StudentDetail } from "@/app/admin/jobs/[id]/results/_components/StudentDetail";
import { useKeys } from "@/app/admin/jobs/[id]/results/_components/useKeys";
import { useResultDetails } from "@/app/admin/jobs/[id]/results/_components/useResultDetails";
import { useResultList, type ShownResults } from "@/app/admin/jobs/[id]/results/_components/useResultList";
import { useShortlist } from "@/app/admin/jobs/[id]/results/_components/useShortlist";
import { Button } from "@/components/ui/Button";
import { Message, Status } from "@/components/ui/Status";
import styles from "./ResultsView.module.css";

const MIN_COMPARED = 2;
const focus = (selector: string) => document.querySelector<HTMLElement>(selector)?.focus();
/** The student whose row holds the focus. */
const focusedStudent = () => document.activeElement?.closest<HTMLElement>("[data-student]")?.dataset.student ?? null;

/** One group of a run: its list, the open student beside it, or two or three students side by side. */
export function ResultsView({ jobId, results }: { jobId: string; results: ShownResults }) {
  const list = useResultList(results);
  const shortlist = useShortlist(jobId, results.shortlisted);
  const [ticked, setTicked] = useState<string[]>([]);
  const [isComparing, setIsComparing] = useState(false);
  const [askedFor, setAskedFor] = useState<string | null>(null);
  const nextFocus = useRef<string | null>(null);

  const { group, shown, page, stamp } = list;
  const rows = page?.rows ?? [];
  const isQueue = group === "NEEDS_LOOK";
  const student = useSearchParams().get("student") ?? (isQueue ? (rows[0]?.studentId ?? null) : null);
  const { detailOf, retry } = useResultDetails(shown.id, isComparing ? ticked : student ? [student] : [], stamp);
  const usesAi = shown.usesAi !== false;

  useEffect(() => {
    if (nextFocus.current) focus(nextFocus.current);
    nextFocus.current = null;
  }, [student, isComparing]);

  const open = (studentId: string) => {
    nextFocus.current = "#student";
    const url = resultsUrl(jobId, group, studentId);
    // Back leads to the list, not through every student looked at.
    if (student) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  };
  const close = () => {
    nextFocus.current = `[data-student="${student}"] [data-open]`;
    window.history.pushState(null, "", resultsUrl(jobId, group));
  };
  const move = (step: 1 | -1) => {
    const at = rows.findIndex(({ studentId }) => studentId === (student ?? focusedStudent()));
    const next = rows[at < 0 ? 0 : at + step]?.studentId;
    if (!next) return;
    if (student) open(next);
    else focus(`[data-student="${next}"] [data-open]`);
  };
  const compare = (isOn: boolean) => {
    if (isOn && ticked.length < MIN_COMPARED) return;
    nextFocus.current = isOn ? "#compare" : `[data-student="${ticked[0]}"] [data-open]`;
    setIsComparing(isOn);
  };
  const toggleListed = () => {
    const id = student ?? focusedStudent();
    if (!id || isComparing) return;
    const needsReason = group !== "STRONG" && group !== "GOOD";
    if (needsReason && !shortlist.isListed(id)) {
      setAskedFor(id);
      if (!student) open(id);
      // The reason field takes the focus itself.
      nextFocus.current = null;
    } else void shortlist.setListed(id, !shortlist.isListed(id));
  };

  const keys = useKeys({
    j: () => !isComparing && move(1),
    k: () => !isComparing && move(-1),
    s: toggleListed,
    c: () => compare(!isComparing),
    "/": () => focus("#search"),
    Escape: () => (isComparing ? compare(false) : student && !isQueue && close()),
  });

  const nameOf = (id: string) => {
    const detail = detailOf(id);
    return rows.find(({ studentId }) => studentId === id)?.name ?? (detail && "result" in detail ? detail.result.name : "Student");
  };
  const at = rows.findIndex(({ studentId }) => studentId === student);
  const detail = student && (
    <StudentDetail
      key={student}
      name={nameOf(student)}
      detail={detailOf(student)}
      usesAi={usesAi}
      onRetry={() => retry(student)}
      shortlistControl={
        <ShortlistControl
          studentId={student}
          group={group}
          shortlist={shortlist}
          isAsking={askedFor === student}
          onAsk={(isAsking) => setAskedFor(isAsking ? student : null)}
        />
      }
    />
  );

  return (
    <>
      {list.hasChanged && (
        <p role="status" className={styles.changed}>
          The results changed.{" "}
          <Button look="text" onClick={list.refresh}>
            Refresh
          </Button>
        </p>
      )}
      {!usesAi && (
        <p className={styles.note}>
          AI was not used in this run. Marks come from skill names alone, and the order is by how well those fit.
        </p>
      )}
      {!student &&
        !isComparing &&
        shown.warnings.map((warning) => (
          <p key={warning} className={styles.note}>
            <Status tone="warning" icon="warning">
              {WARNING_WORDS[warning]}
            </Status>
          </p>
        ))}
      {(isQueue || !student) && !isComparing && <GroupFilter jobId={jobId} group={group} counts={list.counts} />}
      {shortlist.error && <Message tone="bad">{shortlist.error}</Message>}

      {isComparing ? (
        <CompareView
          students={ticked.map((id) => ({ id, name: nameOf(id), detail: detailOf(id) }))}
          onClose={() => compare(false)}
          onRetry={retry}
        />
      ) : isQueue && student ? (
        <section className={styles.queue} aria-label="Needs a look">
          <div className={styles.steps}>
            <p className="muted">{at >= 0 ? `${at + 1} of ${page?.total}` : ""}</p>
            <Button onClick={() => move(-1)} disabled={at <= 0}>
              Previous
            </Button>
            <Button onClick={() => move(1)} disabled={at >= rows.length - 1}>
              Next student
            </Button>
            {at === rows.length - 1 && page?.nextCursor && <Button onClick={list.loadMore}>Load more</Button>}
          </div>
          {detail}
        </section>
      ) : student ? (
        <div className={styles.split}>
          <div>
            <Button look="text" onClick={close}>
              Back to the full list
            </Button>
            <div className={styles.beside}>
              <NarrowList rows={rows} isListed={shortlist.isListed} onOpen={open} current={student} />
            </div>
          </div>
          {detail}
        </div>
      ) : (
        <GroupList
          jobId={jobId}
          list={list}
          isListed={shortlist.isListed}
          onOpen={open}
          ticked={ticked}
          onTick={(id) => setTicked((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]))}
          onCompare={() => compare(true)}
        />
      )}
      {!isComparing && <KeyHelp isOn={keys.isOn} onChange={keys.setIsOn} />}
      {shown.stage === "DONE" && !student && !isComparing && !list.hasChanged && (
        <PublishPanel run={results.shown} isEarlierPublished={results.isEarlierPublished} />
      )}
    </>
  );
}
