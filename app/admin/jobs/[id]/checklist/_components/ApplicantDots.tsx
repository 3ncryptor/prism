import { DOT_FIELD_WIDTH, dotFieldHeight, drawDots, MAX_DOTS } from "@/components/shared/dots";
import styles from "./ApplicantDots.module.css";

/** One dot per student. The sentence above it says the same in numbers, so screen readers skip it. */
export function ApplicantDots({ filled, total }: { filled: number; total: number }) {
  if (total > MAX_DOTS) {
    return (
      <div aria-hidden="true" className={styles.bar}>
        <div style={{ width: `${(100 * filled) / total}%` }} />
      </div>
    );
  }
  return (
    <>
      <p className="muted small">Filled dots can apply. Rings are shut out.</p>
      <svg viewBox={`0 0 ${DOT_FIELD_WIDTH} ${dotFieldHeight(total)}`} aria-hidden="true" className={styles.dots}>
        <path d={drawDots(0, filled, 4)} className={styles.filled} />
        <path d={drawDots(filled, total, 3.4)} className={styles.rings} />
      </svg>
    </>
  );
}
