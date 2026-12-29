"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { CompareView } from "@/app/admin/jobs/[id]/results/_components/CompareView";
import { GroupFilter } from "@/app/admin/jobs/[id]/results/_components/GroupFilter";
import { GroupList } from "@/app/admin/jobs/[id]/results/_components/GroupList";
import { KeyHelp } from "@/app/admin/jobs/[id]/results/_components/KeyHelp";
import { NarrowList } from "@/app/admin/jobs/[id]/results/_components/ResultsTable";
import { resultsUrl } from "@/app/admin/jobs/[id]/results/_components/resultsUrl";
import { WARNING_WORDS } from "@/app/admin/jobs/[id]/results/_components/runWords";
import { ShortlistControl } from "@/app/admin/jobs/[id]/results/_components/ShortlistControl";
import { StudentDetail } from "@/app/admin/jobs/[id]/results/_components/StudentDetail";
import { TunePanel } from "@/app/admin/jobs/[id]/results/_components/TunePanel";
import { useKeys } from "@/app/admin/jobs/[id]/results/_components/useKeys";
import { useResultDetails } from "@/app/admin/jobs/[id]/results/_components/useResultDetails";
import { useResultList, type ShownResults } from "@/app/admin/jobs/[id]/results/_components/useResultList";
import { useShortlist } from "@/app/admin/jobs/[id]/results/_components/useShortlist";
import { useTuning } from "@/app/admin/jobs/[id]/results/_components/useTuning";
import { Headline } from "@/components/layout/Headline";
import { Button } from "@/components/ui/Button";
import { Message, Status } from "@/components/ui/Status";
import { cn } from "@/lib/cn";

const MIN_COMPARED = 2;
const focus = (selector: string) => document.querySelector<HTMLElement>(selector)?.focus();
/** The student whose row holds the focus. */
const focusedStudent = () => document.activeElement?.closest<HTMLElement>("[data-student]")?.dataset.student ?? null;

function headlineOf(counts: ShownResults["counts"]): string {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const good = (counts.STRONG ?? 0) + (counts.GOOD ?? 0);
  if (good === 0) return `None of the ${total} students is a good match`;
  return `${good} of ${total} ${total === 1 ? "student" : "students"} ${good === 1 ? "is" : "are"} a good match`;
}

/** One group of a run: its list, the open student beside it, or two or three students side by side. */
export function ResultsView({ jobId, results }: { jobId: string; results: ShownResults }) {
  const list = useResultList(results);
  const shortlist = useShortlist(jobId, results.shortlisted);
  const [ticked, setTicked] = useState<string[]>([]);
  const [isComparing, setIsComparing] = useState(false);
  const [askedFor, setAskedFor] = useState<string | null>(null);
  const [isTuning, setIsTuning] = useState(false);
  const [isLoading, startLoading] = useTransition();
  const wasTuned = useRef(false);
  const router = useRouter();
  const nextFocus = useRef<string | null>(null);

  const tune = useTuning(results.shown.id, isTuning);
  const { group, shown, page, stamp } = list;
  const rows = page?.rows ?? [];
  const isQueue = group === "NEEDS_LOOK";
  const student = useSearchParams().get("student") ?? (isQueue ? (rows[0]?.studentId ?? null) : null);
  const { detailOf, retry } = useResultDetails(shown.id, isComparing ? ticked : student ? [student] : [], stamp);
  const usesAi = shown.usesAi !== false;

  useEffect(() => {
    if (nextFocus.current) focus(nextFocus.current);
    nextFocus.current = null;
  }, [student, isComparing, isTuning]);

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
  const toggleListed = (id: string | null) => {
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
    s: () => toggleListed(student ?? focusedStudent()),
    c: () => compare(!isComparing),
    "/": () => focus("#search"),
    Escape: () => (isComparing ? compare(false) : student && !isQueue && close()),
  });

  const onLoaded = useEffectEvent(() => {
    if (!wasTuned.current) return;
    wasTuned.current = false;
    list.refresh();
  });
  useEffect(() => {
    if (!isLoading) onLoaded();
  }, [isLoading]);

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

  const canTune = shown.stage === "DONE" && !student && !isComparing;
  const isPanelOpen = canTune && isTuning;
  /** While tuning, what the new settings would give. */
  const counts = (isPanelOpen && tune.preview?.groups) || list.counts;
  const setPanel = (isOpen: boolean) => {
    nextFocus.current = isOpen ? "#tune" : "#open-tune";
    setIsTuning(isOpen);
    tune.change(null);
  };

  return (
    <>
      {list.hasChanged && !isLoading && (
        <p role="status" className="mt-4 animate-fade rounded-xl bg-selected px-4 py-2">
          The results changed.{" "}
          <Button look="text" onClick={list.refresh}>
            Refresh
          </Button>
        </p>
      )}
      {!usesAi && <p className="mt-4">AI was not used in this run. Marks come from skill names alone, and the order is by how well those fit.</p>}
      {!student && !isComparing && (
        <div className="mt-8 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <Headline>{headlineOf(counts)}</Headline>
          {canTune && !isTuning && (
            <Button id="open-tune" onClick={() => setPanel(true)}>
              <SlidersHorizontal /> Tune
            </Button>
          )}
        </div>
      )}
      {!student &&
        !isComparing &&
        shown.warnings.map((warning) => (
          <p key={warning} className="mt-4">
            <Status tone="warning" icon="warning">
              {WARNING_WORDS[warning]}
            </Status>
          </p>
        ))}
      <div className={cn(isPanelOpen && "mt-6 grid items-start gap-6 frame:grid-cols-[288px_minmax(0,1fr)]")}>
        {isPanelOpen && (
          <TunePanel
            tune={tune}
            isPublished={shown.isPublished}
            onClose={() => setPanel(false)}
            onUsed={() => {
              wasTuned.current = true;
              startLoading(() => router.refresh());
            }}
          />
        )}
        <div className="min-w-0">
          {(isQueue || !student) && !isComparing && <GroupFilter jobId={jobId} group={group} counts={counts} />}
          {shortlist.error && <Message tone="bad">{shortlist.error}</Message>}

          {isComparing ? (
            <CompareView
              students={ticked.map((id) => ({ id, name: nameOf(id), detail: detailOf(id) }))}
              onClose={() => compare(false)}
              onRetry={retry}
            />
          ) : student ? (
            <div className="@container mt-6">
              <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-line pb-4">
                <Button onClick={() => move(-1)} disabled={at <= 0}>
                  Previous
                </Button>
                <Button onClick={() => move(1)} disabled={at >= rows.length - 1}>
                  Next student
                </Button>
                {at === rows.length - 1 && page?.nextCursor && <Button onClick={list.loadMore}>Load more</Button>}
                <p className="text-soft tabular-nums">{at >= 0 ? `${at + 1} of ${page?.total}` : ""}</p>
                {!isQueue && (
                  <Button look="quiet" className="ml-auto max-sm:order-first max-sm:w-full max-sm:justify-start max-sm:px-0" onClick={close}>
                    Back to the full list
                  </Button>
                )}
              </div>
              <div className={cn("grid items-start gap-6", !isQueue && "@min-[940px]:grid-cols-[204px_minmax(0,1fr)]")}>
                {!isQueue && (
                  <div className="sticky top-4 hidden max-h-[calc(100dvh-32px)] overflow-y-auto @min-[940px]:block">
                    <NarrowList rows={rows} isListed={shortlist.isListed} onOpen={open} current={student} />
                  </div>
                )}
                {detail}
              </div>
            </div>
          ) : (
            <GroupList
              jobId={jobId}
              list={list}
              isListed={shortlist.isListed}
              onOpen={open}
              onToggleListed={toggleListed}
              ticked={ticked}
              onTick={(id) => setTicked((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]))}
              onCompare={() => compare(true)}
            />
          )}
        </div>
      </div>
      {!isComparing && <KeyHelp isOn={keys.isOn} onChange={keys.setIsOn} />}
    </>
  );
}
