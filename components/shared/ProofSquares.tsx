import { cn } from "@/lib/cn";
import type { MarkSummary } from "@/lib/services/resultService";

type Answer = MarkSummary["answer"];

/** Darker means stronger proof. Half amber waits for a person to judge it. */
const LOOKS: Record<Answer, string> = {
  RESULT: "bg-data-1",
  USED: "bg-data-2",
  RELATED: "bg-data-3",
  LISTED: "border border-line-strong bg-linear-to-t from-data-wait from-50% to-transparent to-50%",
  UNCLEAR: "border border-line-strong bg-linear-to-t from-data-wait from-50% to-transparent to-50%",
  NOT_SHOWN: "border border-line-strong",
  NOT_CHECKED: "border border-dashed border-line-strong",
};

const WORDS: Record<Answer, string> = {
  RESULT: "used, with a result",
  USED: "used",
  RELATED: "something close",
  LISTED: "only listed",
  UNCLEAR: "unclear",
  NOT_SHOWN: "not shown",
  NOT_CHECKED: "not checked",
};

export function ProofSquare({ answer, className }: { answer: Answer; className?: string }) {
  return <i aria-hidden="true" className={cn("inline-block size-3.5 flex-none rounded", LOOKS[answer], className)} />;
}

/** One square per requirement, in the order of the checklist, so that a column of students can be scanned. */
export function ProofSquares({ marks }: { marks: MarkSummary[] }) {
  if (marks.length === 0) return null;
  const say = ({ text, answer }: MarkSummary) => `${text}: ${WORDS[answer]}`;
  return (
    <span role="img" aria-label={marks.map(say).join(", ")} className="inline-flex max-w-40 flex-wrap gap-[3px] align-middle">
      {marks.map((mark, index) => (
        <span key={index} title={say(mark)} className="flex">
          <ProofSquare answer={mark.answer} />
        </span>
      ))}
    </span>
  );
}
