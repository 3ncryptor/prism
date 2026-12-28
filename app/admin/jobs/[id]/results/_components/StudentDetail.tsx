"use client";

import { useState, type ReactNode } from "react";
import { MarkList } from "@/app/admin/jobs/[id]/results/_components/MarkList";
import type { LoadedDetail } from "@/app/admin/jobs/[id]/results/_components/useResultDetails";
import { resumeFileUrl } from "@/components/shared/ProofQuote";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Message, Status } from "@/components/ui/Status";
import { CONFIDENCE_NAMES, GROUP_NAMES } from "@/lib/results/words";
import type { ResultDetail } from "@/lib/services/resultService";
import styles from "./StudentDetail.module.css";

interface StudentDetailProps {
  /** From the list, so it shows before the rest has loaded. */
  name: string;
  detail: LoadedDetail | undefined;
  usesAi: boolean;
  shortlistControl: ReactNode;
  onRetry: () => void;
}

/** One student's result: how strong, how sure, and the proof of every mark. */
export function StudentDetail({ name, detail, usesAi, shortlistControl, onRetry }: StudentDetailProps) {
  const result = detail && "result" in detail ? detail.result : null;
  return (
    <article className={styles.detail} aria-label={name}>
      <div className={styles.top}>
        <div>
          {/* The page moves focus here when a student opens. */}
          <h2 id="student" tabIndex={-1}>
            {name}
          </h2>
          {result && <Facts facts={result.facts} />}
        </div>
        <div className={styles.action}>{shortlistControl}</div>
      </div>
      {!detail && (
        <p role="status" className="muted">
          Loading…
        </p>
      )}
      {detail && "error" in detail && (
        <>
          <Message tone="bad">{detail.error}</Message>
          <FormActions>
            <Button onClick={onRetry}>Try again</Button>
          </FormActions>
        </>
      )}
      {result && <Result result={result} usesAi={usesAi} />}
    </article>
  );
}

function Facts({ facts: { branch, cgpa, batch } }: Pick<ResultDetail, "facts">) {
  return <p className="muted">{[branch ?? "Branch not known", cgpa === null ? "CGPA not known" : `CGPA ${cgpa}`, batch].filter(Boolean).join(", ")}</p>;
}

function Result({ result, usesAi }: { result: ResultDetail; usesAi: boolean }) {
  const { group, otherwise, score, position, confidence, resume, otherRoles, marks, failed, reasons, isWaiting } = result;
  const place = position !== null && `position ${position}${score === null ? " by fit" : ""}`;
  const summary = [score === null ? GROUP_NAMES[group] : `${GROUP_NAMES[group]}, ${score} of 100`, place].filter(Boolean).join(", ");

  return (
    <>
      <p className={styles.summary}>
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
        <ul className={styles.reasons}>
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
      {marks.length > 0 && <MarkList marks={marks} resume={resume} usesAi={usesAi} />}
      {confidence && confidence !== "HIGH" && <Unclear {...result} confidence={confidence} />}
    </>
  );
}

function ResumeLine({ resume: { id, role, isInUse }, otherRoles }: { resume: NonNullable<ResultDetail["resume"]>; otherRoles: string[] }) {
  const compared = otherRoles.length > 0 && ` It fits this job better than their ${new Intl.ListFormat("en-GB").format(otherRoles)} resume${otherRoles.length > 1 ? "s" : ""}.`;
  return (
    <p className="muted">
      Used the {role ?? "only"} resume.{compared}{" "}
      {isInUse ? (
        <a href={resumeFileUrl(id)} target="_blank" rel="noreferrer">
          Open resume<span className="visually-hidden"> in a new tab</span>
        </a>
      ) : (
        "The student has replaced it since this run, so its PDF can't be opened."
      )}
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
    <div className={styles.unclear}>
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
