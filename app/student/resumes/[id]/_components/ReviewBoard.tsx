"use client";

import { useState } from "react";
import { AskForReview } from "@/app/student/resumes/[id]/_components/AskForReview";
import { SkillsToShow } from "@/app/student/resumes/[id]/_components/SkillLists";
import { KINDS, splitBlanks } from "@/app/student/resumes/[id]/_components/reviewWords";
import { RefreshWhileReading } from "@/components/shared/RefreshWhileReading";
import { ResumePanel, type ResumeLine } from "@/components/shared/ResumePanel";
import { CopyButton } from "@/components/ui/CopyButton";
import type { AskedSkill, ReviewView } from "@/lib/services/resumeService";

type Ready = Extract<ReviewView, { state: "READY" }>;

interface ReviewBoardProps {
  id: string;
  review: ReviewView;
  toShow: AskedSkill[];
}

/** What to fix, most useful first, beside the resume with the open line marked. */
export function ReviewBoard({ id, review, toShow }: ReviewBoardProps) {
  const first = review.state === "READY" ? (review.points[0] ?? review.strengths[0]) : undefined;
  const [line, setLine] = useState<ResumeLine | null>(first ? { quote: first.quote, asked: 0 } : null);
  const show = (quote: string) => setLine((before) => ({ quote, asked: (before?.asked ?? 0) + 1 }));

  return (
    <div className="grid items-start gap-x-12 gap-y-10 frame:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      <div className="min-w-0">
        {review.state === "READY" ? <Points review={review} shown={line?.quote ?? null} onShow={show} /> : <NoReview id={id} review={review} />}
        <SkillsToShow skills={toShow} />
        {review.state === "READY" && (
          <>
            <Strengths strengths={review.strengths} onShow={show} />
            <p className="mt-10 text-small text-soft">
              AI wrote this from the text of your resume, and Prism checked that every quoted line is really there. It can still be wrong. Use only
              what is true.
            </p>
          </>
        )}
      </div>
      <div className="min-w-0 rounded-xl bg-sunk p-4 frame:sticky frame:top-4 frame:max-h-[calc(100dvh-32px)] frame:overflow-y-auto">
        <ResumePanel fileUrl={`/api/resumes/${id}/file`} name="you" line={line} />
      </div>
    </div>
  );
}

function NoReview({ id, review }: { id: string; review: Exclude<ReviewView, Ready> }) {
  if (review.state === "MISSING") {
    return (
      <>
        <h1>No review of this resume yet</h1>
        <p className="mt-1 text-soft">Prism can read it like a recruiter would, and say which lines to fix.</p>
        <AskForReview id={id} error={review.error} />
      </>
    );
  }
  if (review.state === "PRIVATE_DETAILS") {
    return (
      <>
        <h1>This resume can&apos;t be reviewed by AI</h1>
        <p className="mt-1 text-soft">
          Prism could not take all your personal details out of the text, so it did not send it. You are still matched with every open job.
        </p>
      </>
    );
  }
  return (
    <>
      <h1>{review.state === "TOMORROW" ? "Your review comes tomorrow" : "Your review is on its way"}</h1>
      <p className="mt-1 text-soft" role="status">
        {review.state === "TOMORROW"
          ? "Today's AI limit is used. Prism goes on by itself, and you don't have to do anything."
          : "It takes about a minute. This page changes by itself."}
      </p>
      {review.state === "WORKING" && <RefreshWhileReading />}
    </>
  );
}

function Points({
  review: { points, messageToReader, titles },
  shown,
  onShow,
}: {
  review: Ready;
  shown: string | null;
  onShow: (quote: string) => void;
}) {
  if (messageToReader) {
    return (
      <>
        <h1>This resume talks to the software that reads it</h1>
        <p className="mt-1 text-soft">
          Some text in it is written for an AI, not for a person. Take it out and upload a new version to get a review.
        </p>
      </>
    );
  }
  if (points.length === 0) {
    return (
      <>
        <h1>Nothing to fix in this resume</h1>
        <p className="mt-1 text-soft">Every line says what you did. Keep it up to date.</p>
      </>
    );
  }
  return (
    <>
      <h1>
        {points.length} {points.length === 1 ? "line" : "lines"} to fix
      </h1>
      <p className="mt-1 text-soft">Most useful first. Fill the blanks only with what is true.</p>
      <ol className="mt-6 grid gap-8">
        {points.map(({ kind, entry, quote, problem, fix, example }) => (
          <li key={`${entry} ${quote}`}>
            <h2>{KINDS[kind]}</h2>
            <QuoteButton quote={quote} isShown={quote === shown} onShow={onShow} />
            {titles[entry] && <p className="text-small text-soft">{titles[entry]}</p>}
            <p className="mt-2">
              {problem} {fix}
            </p>
            {example && (
              <div className="mt-2 rounded-lg bg-sunk px-4 py-2">
                <p className="[overflow-wrap:anywhere]">
                  {splitBlanks(example).map(({ text, isBlank }, index) =>
                    isBlank ? (
                      <span key={index} className="rounded bg-selected px-1 text-accent">
                        {text}
                      </span>
                    ) : (
                      text
                    ),
                  )}
                </p>
                <CopyButton text={example} />
              </div>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

function QuoteButton({ quote, isShown, onShow }: { quote: string; isShown: boolean; onShow: (quote: string) => void }) {
  return (
    <button
      type="button"
      aria-pressed={isShown}
      title="Show it in the resume"
      onClick={() => onShow(quote)}
      className={
        "-mx-2 mt-1 block rounded-lg px-2 py-1 text-left text-soft transition-colors duration-150 [overflow-wrap:anywhere] hover:bg-hover " +
        "aria-pressed:bg-selected aria-pressed:text-ink max-sm:min-h-11"
      }
    >
      &quot;{quote}&quot;
    </button>
  );
}

function Strengths({ strengths, onShow }: Pick<Ready, "strengths"> & { onShow: (quote: string) => void }) {
  if (strengths.length === 0) return null;
  return (
    <section className="mt-10">
      <h2>Already strong</h2>
      <p className="mt-1 text-soft">Write the others like these.</p>
      <ul className="mt-2 grid gap-2">
        {strengths.map(({ entry, quote, why }) => (
          <li key={`${entry} ${quote}`}>
            <QuoteButton quote={quote} isShown={false} onShow={onShow} />
            <p>{why}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
