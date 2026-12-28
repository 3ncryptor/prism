import { ProofQuote } from "@/components/shared/ProofQuote";
import { Status } from "@/components/ui/Status";
import { markWords } from "@/lib/results/words";
import type { Level } from "@/lib/results/marks";
import type { MarkView, ResultDetail } from "@/lib/services/resultService";
import styles from "./MarkList.module.css";

export const LEVEL_NAMES: Record<Level, string> = { CORE: "core", MUST: "must", NICE: "nice" };

const LOOKS = {
  RESULT: { tone: "good" },
  USED: { tone: "good" },
  RELATED: { tone: "warning" },
  LISTED: { tone: "warning" },
  UNCLEAR: { tone: "warning" },
  NOT_SHOWN: { tone: "quiet" },
  NOT_CHECKED: { tone: "quiet", icon: "clock" },
} as const;

interface MarkListProps {
  marks: MarkView[];
  resume: ResultDetail["resume"];
  /** Whether AI was used at all. When it wasn't, the page says so once. */
  usesAi: boolean;
}

/** Every requirement, what the resume shows of it, and the line that shows it. */
export function MarkList({ marks, resume, usesAi }: MarkListProps) {
  // Requirements without anything to read share the end of the list.
  const inOrder = [...marks.filter(({ proof }) => proof), ...marks.filter(({ proof }) => !proof)];
  return (
    <ul className={styles.marks}>
      {inOrder.map((mark) => (
        <li key={mark.itemId}>
          <div className={styles.top}>
            <span>
              <strong>{mark.text}</strong> <span className="muted small">{LEVEL_NAMES[mark.level]}</span>
            </span>
            <span className={styles.answer}>
              <Status {...LOOKS[mark.answer]}>{markWords(mark)}</Status>
              {usesAi && mark.basis.startsWith("CODE") && <span className="muted small"> by code alone</span>}
            </span>
          </div>
          {mark.proof && (
            <p>
              <ProofQuote proof={mark.proof} resumeId={resume?.isInUse ? resume.id : null} />
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
