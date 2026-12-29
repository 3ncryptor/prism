"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { EVENT_STAGES, eventWords, recordOutcome, type Event } from "@/app/admin/jobs/[id]/outcomes/_components/recordOutcome";
import { PackageField } from "@/app/admin/jobs/[id]/outcomes/_components/PackageField";
import { Button } from "@/components/ui/Button";
import { Menu, MenuItem } from "@/components/ui/Menu";
import { Message, Status } from "@/components/ui/Status";
import { Table } from "@/components/ui/Table";
import { cn } from "@/lib/cn";
import { GROUP_NAMES, REASON_NAMES, STAGE_NAMES } from "@/lib/results/words";
import { STOP_REASONS, type Stage } from "@/lib/schemas/shortlist";
import type { JobOutcomes, OutcomeRow } from "@/lib/services/outcomeService";

interface OutcomesViewProps {
  jobId: string;
  /** Only those who were sent. */
  rows: OutcomeRow[];
  stages: JobOutcomes["stages"];
}

interface Answer {
  tone: "good" | "bad";
  words: string;
  /** Moves the students back after all, when they were further. */
  correct?: () => void;
}

export function OutcomesView({ jobId, rows, stages }: OutcomesViewProps) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("SENT");
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [answer, setAnswer] = useState<Answer>();
  const inStage = new Set(stages.find((one) => one.stage === stage)?.studentIds);
  const shown = rows.filter(({ studentId }) => inStage.has(studentId));
  const open = rows.filter(({ isBehind }) => isBehind).length;

  async function record(studentIds: string[], event: Event, isCorrection = false) {
    const result = await recordOutcome(jobId, { studentIds }, event, { isCorrection });
    if (!result.ok) return setAnswer({ tone: "bad", words: result.error.message });
    const { recorded, skipped } = result.data;
    const further = skipped.filter(({ problem }) => problem === "FURTHER");
    setAnswer(
      skipped.length > 0
        ? {
            tone: "bad",
            words: `${skipped.map(({ name }) => name).join(", ")} did not change: ${further.length > 0 ? "already further than this." : "the offer is already accepted."}`,
            correct:
              further.length > 0
                ? () =>
                    void record(
                      further.map(({ studentId }) => studentId),
                      event,
                      true,
                    )
                : undefined,
          }
        : { tone: "good", words: `${recorded.length === 1 ? recorded[0].name : `${recorded.length} students`}: ${eventWords(event)}` },
    );
    setTicked(new Set());
    router.refresh();
  }

  const tick = (id: string, isTicked: boolean) => setTicked(new Set(isTicked ? [...ticked, id] : [...ticked].filter((other) => other !== id)));

  return (
    <>
      <ul aria-label="Stages" className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        {stages.map((one) => (
          <li key={one.stage}>
            <button
              type="button"
              aria-pressed={stage === one.stage}
              onClick={() => setStage(one.stage)}
              className="w-full cursor-pointer border-t-2 border-line-strong pt-2 text-left transition-colors duration-150 hover:border-soft aria-pressed:border-accent"
            >
              <span className="block text-figure leading-10 font-semibold tracking-tight tabular-nums">{one.count}</span>
              <span className={cn(stage === one.stage ? "font-medium" : "text-soft")}>{STAGE_NAMES[one.stage]}</span>
            </button>
          </li>
        ))}
      </ul>
      {open > 0 && (
        <p className="mt-6">
          <Status tone="warning">
            {open === 1 ? "1 student was" : `${open} students were`} most likely not chosen, because others went further. Pick a reason, so Prism can
            learn from it.
          </Status>
        </p>
      )}
      {answer && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Message tone={answer.tone}>{answer.words}</Message>
          {answer.correct && <Button onClick={answer.correct}>Move back anyway</Button>}
        </div>
      )}
      <div className="mt-4">
        <Table caption="Outcomes" stacks>
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Select</span>
              </th>
              <th scope="col">Student</th>
              <th scope="col">Group</th>
              <th scope="col">Now</th>
              <th scope="col">Stopped by</th>
              <th scope="col" data-number>
                Lakh a year
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <Row key={row.studentId} jobId={jobId} row={row} isTicked={ticked.has(row.studentId)} onTick={tick} onRecord={record} />
            ))}
          </tbody>
        </Table>
        {shown.length === 0 && <p className="mt-4 text-soft">No one is at this stage yet.</p>}
      </div>
      {ticked.size > 0 && (
        <section
          aria-label="Selected students"
          className="sticky bottom-2 z-20 mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-float px-4 py-2 shadow-float max-frame:bottom-[calc(var(--tabbar)+8px)]"
        >
          <p className="tabular-nums">{ticked.size} selected</p>
          <EventMenu label="Move to" events={["SENT", ...EVENT_STAGES]} onPick={(event) => void record([...ticked], event)} />
          <EventMenu label="Set reason" events={STOP_REASONS} onPick={(event) => void record([...ticked], event)} />
          <Button look="text" onClick={() => setTicked(new Set())}>
            Clear
          </Button>
        </section>
      )}
    </>
  );
}

interface RowProps {
  jobId: string;
  row: OutcomeRow;
  isTicked: boolean;
  onTick: (id: string, isTicked: boolean) => void;
  onRecord: (studentIds: string[], event: Event) => Promise<void>;
}

function Row({ jobId, row, isTicked, onTick, onRecord }: RowProps) {
  const { studentId, name, group, stage, stoppedBy, isBehind, lakhs } = row;
  const tone = stage === "ACCEPTED" || (stage === "OFFER" && !stoppedBy) ? "good" : "quiet";
  return (
    <tr className="max-sm:relative">
      <td className="w-8.5 max-sm:absolute max-sm:top-2 max-sm:right-0 max-sm:w-auto">
        <input
          type="checkbox"
          className="size-4.5 accent-accent"
          aria-label={`Select ${name}`}
          checked={isTicked}
          onChange={(event) => onTick(studentId, event.target.checked)}
        />
      </td>
      <th scope="row" className="wrap-anywhere max-sm:pr-8!">
        <Link href={`/admin/students/${studentId}`}>{name}</Link>
      </th>
      <td data-label="Group">{group ? GROUP_NAMES[group] : "No result"}</td>
      <td data-label="Now">{stage && <Status tone={tone}>{STAGE_NAMES[stage]}</Status>}</td>
      <td className={cn(!stoppedBy && !isBehind && "max-sm:hidden!")}>
        {stoppedBy && REASON_NAMES[stoppedBy]}
        {isBehind && <EventMenu label="Pick a reason" about={name} events={STOP_REASONS} onPick={(event) => void onRecord([studentId], event)} />}
      </td>
      <td data-number className={cn(stage !== "ACCEPTED" && "max-sm:hidden!")}>
        {stage === "ACCEPTED" && <PackageField jobId={jobId} studentId={studentId} name={name} saved={lakhs} />}
      </td>
    </tr>
  );
}

interface EventMenuProps {
  label: string;
  /** Whose reason it is, for screen readers. */
  about?: string;
  events: readonly Event[];
  onPick: (event: Event) => void;
}

function EventMenu({ label, about, events, onPick }: EventMenuProps) {
  return (
    <Menu
      align="start"
      trigger={
        <Button aria-label={about && `${label}: ${about}`}>
          {label} <ChevronDown aria-hidden="true" className="size-3.5" />
        </Button>
      }
    >
      {events.map((event) => (
        <MenuItem key={event} onSelect={() => onPick(event)}>
          {eventWords(event)}
        </MenuItem>
      ))}
    </Menu>
  );
}
