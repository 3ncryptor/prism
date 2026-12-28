import Link from "next/link";
import styles from "./Brand.module.css";

const FILLED = [[3, 3], [8.5, 3], [14, 3], [3, 8.5], [8.5, 8.5], [3, 14]];
const EMPTY = [[14, 8.5], [8.5, 14], [14, 14]];

/** One dot is one student, so the logo is nine of them. */
export function Brand() {
  return (
    <Link href="/" className={styles.brand}>
      <svg width="17" height="17" viewBox="0 0 17 17" aria-hidden="true">
        {FILLED.map(([x, y]) => (
          <circle key={`${x} ${y}`} cx={x} cy={y} r="2" fill="currentColor" />
        ))}
        {EMPTY.map(([x, y]) => (
          <circle key={`${x} ${y}`} cx={x} cy={y} r="1.6" fill="none" stroke="currentColor" />
        ))}
      </svg>
      Prism
    </Link>
  );
}
