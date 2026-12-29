"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowUp, Check, Sparkles, Square, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { Answer, Question } from "@/app/admin/jobs/[id]/_components/ask/Answer";
import { useAsk, type Asking } from "@/app/admin/jobs/[id]/_components/ask/useAsk";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { Message } from "@/components/ui/Status";
import type { ToolName } from "@/lib/schemas/assistant";

const MAX_QUESTION = 500;
const FEW_LEFT = 5;

const STEPS: Record<ToolName, string> = {
  searchProof: "Searching the resumes",
  getResult: "Reading a result",
  compareStudents: "Comparing students",
  previewChange: "Trying the change, without saving it",
};

/** The assistant, beside every page of a job. It reads, and changes nothing. The page behind stays usable. */
export function AskPrism({ jobId }: { jobId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const { view, asking, isBusy, loadError, load, ask, startNew, stop } = useAsk(jobId);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const turns = view?.thread?.turns ?? [];
  const isEmpty = turns.length === 0 && !asking;

  useEffect(() => {
    if (isOpen) end.current?.scrollIntoView({ block: "end" });
  }, [isOpen, turns.length, asking]);

  const send = (question: string) => {
    if (!question.trim() || isBusy || !view) return;
    setText("");
    void ask(question.trim());
    field.current?.focus();
  };
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    send(text);
  };
  const handleKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send(text);
  };
  const setOpen = (next: boolean) => {
    setIsOpen(next);
    if (next && !view) void load();
  };

  return (
    <Dialog.Root open={isOpen} onOpenChange={setOpen} modal={false}>
      <Dialog.Trigger asChild>
        <Button className="text-accent">
          <Sparkles aria-hidden="true" /> Ask Prism
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Content
          onInteractOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            field.current?.focus();
          }}
          className={
            "fixed z-40 flex flex-col overflow-hidden bg-(--glass) shadow-float outline-none backdrop-blur-xl backdrop-saturate-180 " +
            "animate-pop max-frame:inset-x-0 max-frame:top-10 max-frame:bottom-0 max-frame:z-50 max-frame:rounded-t-2xl " +
            "frame:inset-y-4 frame:right-4 frame:w-100 frame:origin-top-right frame:rounded-2xl [@media(prefers-reduced-transparency:reduce)]:bg-float print:hidden"
          }
        >
          <div className="flex items-center gap-2 border-b border-line py-2 pr-2 pl-4">
            <Dialog.Title className="flex-1 text-body font-semibold">Ask Prism</Dialog.Title>
            {turns.length > 0 && (
              <Button look="quiet" onClick={startNew} disabled={isBusy}>
                New
              </Button>
            )}
            <Dialog.Close asChild>
              <Button look="quiet" aria-label="Close">
                <X aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain p-4" tabIndex={0} role="group" aria-label="Conversation">
            <div className="grid gap-4">
              {(isEmpty || !view) && (
                <Dialog.Description className="text-soft">
                  Ask about the students of this job. Every answer shows the lines it comes from, and nothing is changed.
                </Dialog.Description>
              )}
              {!view && !loadError && <Skeleton className="h-24 rounded-lg" />}
              {loadError && (
                <div>
                  <Message tone="bad">{loadError}</Message>
                  <Button onClick={() => void load()}>Try again</Button>
                </div>
              )}
              {view && isEmpty && (
                <ul className="grid gap-1.5">
                  {view.starters.map((starter) => (
                    <li key={starter}>
                      <button
                        type="button"
                        onClick={() => send(starter)}
                        className="min-h-11 w-full cursor-pointer rounded-xl bg-float px-3 py-2 text-left shadow-low transition-colors duration-150 wrap-anywhere hover:bg-hover"
                      >
                        {starter}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {turns.map((turn) => (
                <Answer key={turn.id} turn={turn} jobId={jobId} />
              ))}
              {asking && <Waiting asking={asking} onRetry={() => send(asking.question)} />}
            </div>
            <p role="status" className="visually-hidden">
              {isBusy ? "Prism is working on the answer." : turns.length > 0 && !asking ? "The answer is ready." : ""}
            </p>
            <div ref={end} />
          </div>
          <form onSubmit={handleSubmit} className="border-t border-line p-3">
            <div className="flex items-end gap-2 rounded-xl border border-line-strong bg-float p-1.5 focus-within:border-accent">
              <textarea
                ref={field}
                aria-label="Question"
                rows={1}
                maxLength={MAX_QUESTION}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={handleKey}
                placeholder="Ask about these students"
                className="field-sizing-content max-h-32 min-h-8 min-w-0 flex-1 resize-none border-0! bg-transparent! px-2 py-1.5 outline-none! placeholder:text-soft"
              />
              {isBusy ? (
                <Button aria-label="Stop" onClick={stop}>
                  <Square aria-hidden="true" />
                </Button>
              ) : (
                <Button type="submit" look="main" aria-label="Ask" disabled={!text.trim() || !view}>
                  <ArrowUp aria-hidden="true" />
                </Button>
              )}
            </div>
            {view && view.questionsLeft <= FEW_LEFT && (
              <p className="mt-1.5 text-small text-soft">
                {view.questionsLeft === 0 ? "No questions left" : `${view.questionsLeft} left`} for today. Google&apos;s free plan is shared by the
                whole team.
              </p>
            )}
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** What it is doing right now, from the service itself. */
function Waiting({ asking: { question, steps, error }, onRetry }: { asking: Asking; onRetry: () => void }) {
  return (
    <>
      <Question>{question}</Question>
      {error ? (
        <div>
          <Message tone="bad">{error}</Message>
          <Button onClick={onRetry}>Ask again</Button>
        </div>
      ) : (
        <ul className="grid gap-1.5 text-soft">
          {(steps.length === 0 ? ["Reading the question"] : steps.map((step) => STEPS[step])).map((words, index, all) => (
            <li key={index} className="flex items-center gap-2">
              {index < all.length - 1 ? (
                <Check aria-hidden="true" className="size-4 text-good" />
              ) : (
                <i aria-hidden="true" className="mx-1 size-2 animate-pulse rounded-full bg-accent" />
              )}
              {words}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
