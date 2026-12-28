import styles from "./SkipLink.module.css";

/** Lets a keyboard user jump past the links. It appears when it has the focus. */
export function SkipLink() {
  return (
    <a href="#main" className={styles.skip}>
      Skip to the page
    </a>
  );
}
