import { ProofQuote } from "@/components/shared/ProofQuote";
import { ProofSquare } from "@/components/shared/ProofSquares";
import { markWords } from "@/lib/results/words";
import type { Level } from "@/lib/results/marks";
import type { MarkView } from "@/lib/services/resultService";

export const LEVEL_NAMES: Record<Level, string> = { CORE: "core", MUST: "must", NICE: "nice" };

interface MarkListProps {
  marks: MarkView[];
  /** Null when the student has replaced the resume, so its PDF can't be opened. */
  resumeId: string | null;
  /** Whether AI was used at all. When it wasn't, the page says so once. */
  usesAi: boolean;
  /** The requirement whose line the resume shows now. */
  shownId: string | null;
  onShow: (itemId: string) => void;
}

/** Requirements with a line to read come first. */
export const inOrder = (marks: MarkView[]): MarkView[] => [...marks.filter(({ proof }) => proof), ...marks.filter(({ proof }) => !proof)];

/** Every requirement, what the resume shows of it, and the line that shows it. */
export function MarkList({ marks, resumeId, usesAi, shownId, onShow }: MarkListProps) {
  return (
    <ul className="mt-4">
      {inOrder(marks).map((mark) => (
        <li key={mark.itemId} className="flex gap-3 border-t border-line py-2.5">
          <ProofSquare answer={mark.answer} className="mt-1" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap justify-between gap-x-4">
              <span className="[overflow-wrap:anywhere]">
                <strong className="font-semibold">{mark.text}</strong> <span className="text-small text-soft">{LEVEL_NAMES[mark.level]}</span>
              </span>
              <span className="text-soft">
                {markWords(mark)}
                {usesAi && mark.basis.startsWith("CODE") && <span className="text-small"> by code alone</span>}
              </span>
            </div>
            {mark.proof && (
              <ProofQuote proof={mark.proof} resumeId={resumeId} isShown={shownId === mark.itemId} onShow={() => onShow(mark.itemId)} />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
