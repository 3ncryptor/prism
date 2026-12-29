"use client";

import { useState, type ReactNode } from "react";
import { inOrder, MarkList } from "@/app/admin/jobs/[id]/results/_components/MarkList";
import type { LoadedDetail } from "@/app/admin/jobs/[id]/results/_components/useResultDetails";
import { ResumePanel } from "@/components/shared/ResumePanel";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Skeleton } from "@/components/ui/Skeleton";
import { Message, Status } from "@/components/ui/Status";
import { Toggle, ToggleGroup } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import { CONFIDENCE_NAMES, GROUP_NAMES } from "@/lib/results/words";
import type { ResultDetail } from "@/lib/services/resultService";

interface StudentDetailProps {
  /** From the list, so it shows before the rest has loaded. */
  name: string;
  detail: LoadedDetail | undefined;
  usesAi: boolean;
  shortlistControl: ReactNode;
  onRetry: () => void;
}

/** One student's result: how strong, how sure, and the proof of every mark, beside the resume itself. */
export function StudentDetail({ name, detail, usesAi, shortlistControl, onRetry }: StudentDetailProps) {
  const result = detail && "result" in detail ? detail.result : null;
  const resumeId = result?.resume?.isInUse ? result.resume.id : null;
  const [chosen, setChosen] = useState<{ itemId: string | null; asked: number }>({ itemId: null, asked: 0 });
  /** Only a narrow screen has to choose. A wide one shows both. */
  const [isResumeInFront, setIsResumeInFront] = useState(false);
  const proven = result ? inOrder(result.marks).filter(({ proof }) => proof) : [];
  const shown = proven.find(({ itemId }) => itemId === chosen.itemId) ?? proven[0] ?? null;

  return (
    <article className="@container min-w-0" aria-label={name}>
      {resumeId && (
        <div className="mb-4 @min-[680px]:hidden">
          <ToggleGroup label="Show">
            <Toggle isOn={!isResumeInFront} onClick={() => setIsResumeInFront(false)}>
              Why
            </Toggle>
            <Toggle isOn={isResumeInFront} onClick={() => setIsResumeInFront(true)}>
              Resume
            </Toggle>
          </ToggleGroup>
        </div>
      )}
      <div className={cn("grid items-start gap-6", resumeId && "@min-[680px]:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]")}>
        <div className={cn("min-w-0", resumeId ? isResumeInFront && "@max-[680px]:hidden" : "max-w-170")}>
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2.5">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              {/* The page moves focus here when a student opens. */}
              <h2 id="student" tabIndex={-1} className="text-large leading-7 tracking-tight outline-none">
                {name}
              </h2>
              {result && <Facts facts={result.facts} />}
            </div>
            <div>{shortlistControl}</div>
          </div>
          {!detail && (
            <div className="mt-5 grid gap-3">
              <p role="status" className="text-soft">
                Loading…
              </p>
              {["w-4/5", "w-full", "w-full", "w-3/5"].map((width, index) => (
                <Skeleton key={index} className={cn("h-9", width)} />
              ))}
            </div>
          )}
          {detail && "error" in detail && (
            <>
              <Message tone="bad">{detail.error}</Message>
              <FormActions>
                <Button onClick={onRetry}>Try again</Button>
              </FormActions>
            </>
          )}
          {result && <Summary result={result} />}
          {result && result.marks.length > 0 && (
            <MarkList
              marks={result.marks}
              resumeId={resumeId}
              usesAi={usesAi}
              shownId={shown?.itemId ?? null}
              onShow={(itemId) => {
                setChosen(({ asked }) => ({ itemId, asked: asked + 1 }));
                setIsResumeInFront(true);
              }}
            />
          )}
          {result?.confidence && result.confidence !== "HIGH" && <Unclear {...result} confidence={result.confidence} />}
        </div>
        {resumeId && (
          <div
            className={cn(
              "min-w-0 rounded-xl bg-sunk p-3 @min-[680px]:sticky @min-[680px]:top-4 @min-[680px]:max-h-[calc(100dvh-32px)] @min-[680px]:overflow-y-auto",
              !isResumeInFront && "@max-[680px]:hidden",
            )}
          >
            <ResumePanel resumeId={resumeId} name={name} line={shown?.proof ? { ...shown.proof, asked: chosen.asked } : null} />
          </div>
        )}
      </div>
    </article>
  );
}

function Facts({ facts: { branch, cgpa, batch } }: Pick<ResultDetail, "facts">) {
  return <p className="muted">{[branch ?? "Branch not known", cgpa === null ? "CGPA not known" : `CGPA ${cgpa}`, batch].filter(Boolean).join(", ")}</p>;
}

function Summary({ result }: { result: ResultDetail }) {
  const { group, otherwise, score, position, confidence, resume, otherRoles, failed, reasons, isWaiting } = result;
  const place = position !== null && `position ${position}${score === null ? " by fit" : ""}`;
  const summary = [score === null ? GROUP_NAMES[group] : `${GROUP_NAMES[group]}, ${score} of 100`, place].filter(Boolean).join(", ");

  return (
    <>
      <p className="mt-3 text-medium leading-6">
        <strong>{summary}</strong>
        {confidence && `, ${CONFIDENCE_NAMES[confidence].toLowerCase()} confidence`}
        {otherwise && otherwise !== group && `. The marks alone would say ${GROUP_NAMES[otherwise]}.`}
      </p>
      {isWaiting && (
        <Status tone="quiet" icon="clock">
          AI has not read this resume yet. These marks come from code and may change.
        </Status>
      )}
      {failed.length > 0 && <p>This job asks for {failed.join(" and ")}. Prism did not mark this resume.</p>}
      {reasons.length > 0 && (
        <ul className="my-2.5 grid gap-1.5">
          {reasons.map((reason) => (
            <li key={reason}>
              <Status tone="warning" icon="warning">
                {reason}
              </Status>
            </li>
          ))}
        </ul>
      )}
      {resume && <ResumeLine resume={resume} otherRoles={otherRoles} />}
    </>
  );
}

function ResumeLine({ resume: { role, isInUse }, otherRoles }: { resume: NonNullable<ResultDetail["resume"]>; otherRoles: string[] }) {
  const compared = otherRoles.length > 0 && ` It fits this job better than their ${new Intl.ListFormat("en-GB").format(otherRoles)} resume${otherRoles.length > 1 ? "s" : ""}.`;
  return (
    <p className="muted">
      Used the {role ?? "only"} resume.{compared}{" "}
      {!isInUse && "The student has replaced it since this run, so its PDF can't be opened."}
    </p>
  );
}

const MAX_NAMED = 3;

/** Why Prism is not sure, and what to ask. */
function Unclear({ confidence, unclear, question }: { confidence: "MEDIUM" | "LOW" } & Pick<ResultDetail, "unclear" | "question">) {
  if (unclear.length === 0) return null;
  const named = unclear.slice(0, MAX_NAMED);
  const rest = unclear.length - named.length;
  const list = new Intl.ListFormat("en-GB").format(rest > 0 ? [...named, `${rest} more`] : named);
  return (
    <div className="grid gap-1 border-t border-line pt-3.5">
      <p>
        <strong>{CONFIDENCE_NAMES[confidence]} confidence:</strong> the resume does not settle {list}.
      </p>
      {question && (
        <p>
          Ask: &quot;{question}&quot; <CopyButton key={question} text={question} />
        </p>
      )}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"Copy" | "Copied" | "Could not copy">("Copy");
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setState("Copied"),
      () => setState("Could not copy"),
    );
  return (
    <Button look="text" onClick={copy} aria-live="polite">
      {state}
    </Button>
  );
}
