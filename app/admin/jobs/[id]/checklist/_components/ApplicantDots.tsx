import styles from "./ApplicantDots.module.css";

const PER_ROW = 40;
const STEP = 10;
/** The empty space after each ten dots, which makes them easy to count. */
const GAP = 8;
const WIDTH = PER_ROW * STEP + 3 * GAP;
/** More dots than this are too many to count or to draw, so a bar takes over. */
const MAX_DOTS = 1000;

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

function draw(from: number, to: number, radius: number): string {
  return Array.from({ length: to - from }, (_, n) => {
    const column = (from + n) % PER_ROW;
    const row = Math.floor((from + n) / PER_ROW);
    return circle(column * STEP + Math.floor(column / 10) * GAP + STEP / 2, row * STEP + STEP / 2, radius);
  }).join("");
}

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
      <svg viewBox={`0 0 ${WIDTH} ${Math.ceil(total / PER_ROW) * STEP}`} aria-hidden="true" className={styles.dots}>
        <path d={draw(0, filled, 4)} className={styles.filled} />
        <path d={draw(filled, total, 3.4)} className={styles.rings} />
      </svg>
    </>
  );
}
